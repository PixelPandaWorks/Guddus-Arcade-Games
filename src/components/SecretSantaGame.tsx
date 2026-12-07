import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  Settings2,
  Shuffle,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  DaylightOnlinePanel,
  RoomCodeBar,
  generateRoomCode,
  useTabletopAuth,
} from './DaylightOnlinePanel';
import { SecretSantaExclusions } from './SecretSantaExclusions';
import {
  ExclusionPair,
  MAX_SANTA_PLAYERS,
  MIN_SANTA_PLAYERS,
  addExclusionPair,
  checkSecretSantaFeasibility,
  pruneExclusions,
  removeExclusionPair,
  solveSecretSantaDraw,
} from '../utils/secretSantaLogic';
import { gameAudio } from '../utils/gameAudio';

interface SecretSantaGameProps {
  initialJoinId?: string | null;
}

type Mode = 'offline' | 'online';

interface OfflineParticipant {
  id: string;
  name: string;
}

interface OnlineSantaRoom {
  status: 'waiting' | 'drawn';
  hostId: string;
  playerIds: string[];
  playerNames: Record<string, string>;
  exclusions: ExclusionPair[];
  budget: string;
  revealedIds: string[];
  drawNumber: number;
}

interface PrivateAssignmentDoc {
  recipientId: string;
  recipientName: string;
  drawNumber: number;
}

const OFFLINE_STORAGE_KEY = 'arcadia_secret_santa_offline_v1';

interface SavedOfflineSetup {
  participants: OfflineParticipant[];
  exclusions: ExclusionPair[];
  budget: string;
}

function loadOfflineSetup(): SavedOfflineSetup {
  const defaults: SavedOfflineSetup = {
    participants: [
      { id: 'p1', name: 'Alex' },
      { id: 'p2', name: 'Jordan' },
      { id: 'p3', name: 'Maya' },
      { id: 'p4', name: 'Sam' },
    ],
    exclusions: [],
    budget: '',
  };
  try {
    const raw = localStorage.getItem(OFFLINE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.participants) || parsed.participants.length < 2) {
      return defaults;
    }
    const participants: OfflineParticipant[] = parsed.participants
      .slice(0, MAX_SANTA_PLAYERS)
      .filter((p: unknown): p is OfflineParticipant => {
        if (!p || typeof p !== 'object') return false;
        const obj = p as { id?: unknown; name?: unknown };
        return typeof obj.id === 'string' && typeof obj.name === 'string' && obj.name.trim().length > 0;
      })
      .map((p: OfflineParticipant) => ({ id: p.id, name: p.name.trim().slice(0, 24) }));

    if (participants.length < 2) return defaults;
    const validIds = participants.map((p) => p.id);
    const exclusions = Array.isArray(parsed.exclusions)
      ? pruneExclusions(parsed.exclusions, validIds)
      : [];
    const budget = typeof parsed.budget === 'string' ? parsed.budget.slice(0, 40) : '';
    return { participants, exclusions, budget };
  } catch {
    return defaults;
  }
}

function saveOfflineSetup(data: SavedOfflineSetup): void {
  try {
    localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export default function SecretSantaGame({ initialJoinId }: SecretSantaGameProps) {
  const [mode, setMode] = useState<Mode>(() => (initialJoinId ? 'online' : 'offline'));
  const [muted, setMuted] = useState(() => gameAudio.isMuted());

  // Offline state
  const initialSaved = useMemo(() => loadOfflineSetup(), []);
  const [offlinePlayers, setOfflinePlayers] = useState<OfflineParticipant[]>(initialSaved.participants);
  const [offlineExclusions, setOfflineExclusions] = useState<ExclusionPair[]>(initialSaved.exclusions);
  const [offlineBudget, setOfflineBudget] = useState<string>(initialSaved.budget);
  const [newNameInput, setNewNameInput] = useState<string>('');
  const [offlineError, setOfflineError] = useState<string | null>(null);

  const [offlineAssignments, setOfflineAssignments] = useState<Record<string, string> | null>(null);
  const [offlineRevealedIds, setOfflineRevealedIds] = useState<string[]>([]);
  const [activeRevealModal, setActiveRevealModal] = useState<{
    giverId: string;
    step: 'confirm' | 'revealed';
  } | null>(null);

  // Online state
  const { user, alias, setAlias, ensureSignedIn } = useTabletopAuth();
  const [roomId, setRoomId] = useState<string | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineSantaRoom | null>(null);
  const [myAssignment, setMyAssignment] = useState<PrivateAssignmentDoc | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineBudgetDraft, setOnlineBudgetDraft] = useState<string>('');
  const [unwrappedDrawNumber, setUnwrappedDrawNumber] = useState<number>(0);
  const [hideOnlineRecipient, setHideOnlineRecipient] = useState<boolean>(false);

  const autoJoinedRef = useRef(false);

  // Persist offline setup changes
  useEffect(() => {
    saveOfflineSetup({
      participants: offlinePlayers,
      exclusions: offlineExclusions,
      budget: offlineBudget,
    });
  }, [offlinePlayers, offlineExclusions, offlineBudget]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    gameAudio.setMuted(next);
  };

  // =====================================
  // OFFLINE HANDLERS
  // =====================================
  const offlineFeasibility = useMemo(() => {
    const ids = offlinePlayers.map((p) => p.id);
    return checkSecretSantaFeasibility(
      ids,
      offlineExclusions,
      (id) => offlinePlayers.find((p) => p.id === id)?.name || 'Participant'
    );
  }, [offlinePlayers, offlineExclusions]);

  const handleAddOfflinePlayer = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNameInput.trim().slice(0, 24);
    if (!trimmed) return;
    if (offlinePlayers.length >= MAX_SANTA_PLAYERS) {
      setOfflineError(`Maximum ${MAX_SANTA_PLAYERS} participants supported.`);
      return;
    }
    const duplicate = offlinePlayers.some(
      (p) => p.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setOfflineError(`"${trimmed}" is already on the list.`);
      gameAudio.error();
      return;
    }
    gameAudio.click();
    setOfflineError(null);
    const id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    setOfflinePlayers((prev) => [...prev, { id, name: trimmed }]);
    setNewNameInput('');
  };

  const handleRemoveOfflinePlayer = (id: string) => {
    gameAudio.click();
    setOfflineError(null);
    setOfflinePlayers((prev) => {
      const next = prev.filter((p) => p.id !== id);
      setOfflineExclusions((ex) => pruneExclusions(ex, next.map((x) => x.id)));
      return next;
    });
  };

  const handleRunOfflineDraw = () => {
    setOfflineError(null);
    const ids = offlinePlayers.map((p) => p.id);
    const pruned = pruneExclusions(offlineExclusions, ids);
    const solved = solveSecretSantaDraw(ids, pruned);
    if (!solved) {
      gameAudio.error();
      setOfflineError(offlineFeasibility.reason || 'No valid draw possible with current exclusions.');
      return;
    }
    gameAudio.win();
    setOfflineAssignments(solved);
    setOfflineRevealedIds([]);
    setActiveRevealModal(null);
  };

  const handleOfflineCardTap = (giverId: string) => {
    if (offlineRevealedIds.includes(giverId)) return;
    gameAudio.click();
    setActiveRevealModal({ giverId, step: 'confirm' });
  };

  const handleOfflineConfirmReveal = () => {
    if (!activeRevealModal) return;
    gameAudio.win();
    setActiveRevealModal({ ...activeRevealModal, step: 'revealed' });
  };

  const handleOfflineFinishReveal = () => {
    if (!activeRevealModal) return;
    gameAudio.click();
    const seenId = activeRevealModal.giverId;
    setOfflineRevealedIds((prev) => (prev.includes(seenId) ? prev : [...prev, seenId]));
    setActiveRevealModal(null);
  };

  // =====================================
  // ONLINE FIRESTORE HANDLERS
  // =====================================
  const handleCreateRoom = async (desiredName: string) => {
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(desiredName);
      const code = generateRoomCode();
      await setDoc(doc(db, 'secret_santa_games', code), {
        status: 'waiting',
        hostId: uid,
        playerIds: [uid],
        playerNames: { [uid]: name },
        exclusions: [],
        budget: '',
        revealedIds: [],
        drawNumber: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      gameAudio.click();
      setRoomId(code);
      setMyAssignment(null);
      setUnwrappedDrawNumber(0);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not create Secret Santa room.');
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
        const roomRef = doc(db, 'secret_santa_games', code);
        const snap = await getDoc(roomRef);

        if (!snap.exists()) {
          setOnlineError(`Room ${code} was not found.`);
          return;
        }
        const data = snap.data() as OnlineSantaRoom;
        const alreadyIn = data.playerIds.includes(uid);

        if (!alreadyIn) {
          if (data.status !== 'waiting') {
            setOnlineError('Names have already been drawn in that room.');
            return;
          }
          if (data.playerIds.length >= MAX_SANTA_PLAYERS) {
            setOnlineError(`Room is full (${MAX_SANTA_PLAYERS} participants max).`);
            return;
          }
          await updateDoc(roomRef, {
            playerIds: [...data.playerIds, uid],
            playerNames: { ...data.playerNames, [uid]: name },
            updatedAt: serverTimestamp(),
          });
        }

        gameAudio.click();
        setRoomId(code);
        setMyAssignment(null);
        setUnwrappedDrawNumber(0);
      } catch (err) {
        setOnlineError(err instanceof Error ? err.message : 'Could not join room.');
      } finally {
        setOnlineBusy(false);
      }
    },
    [ensureSignedIn]
  );

  // Auto-join from invite link (?game=secretsanta&join=CODE) if user has a saved alias
  useEffect(() => {
    if (initialJoinId && !autoJoinedRef.current && alias.trim()) {
      autoJoinedRef.current = true;
      void handleJoinRoom(initialJoinId, alias);
    }
  }, [alias, handleJoinRoom, initialJoinId]);

  // Subscribe to online room doc
  useEffect(() => {
    if (mode !== 'online' || !roomId) return;
    const roomRef = doc(db, 'secret_santa_games', roomId);
    const unsub = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          setOnlineError('Room no longer exists.');
          setRoomId(null);
          setOnlineRoom(null);
          setMyAssignment(null);
          return;
        }
        const data = snap.data() as OnlineSantaRoom;
        setOnlineRoom(data);
        setOnlineBudgetDraft(data.budget || '');
      },
      (err) => {
        setOnlineError(err.message);
      }
    );
    return () => unsub();
  }, [mode, roomId]);

  // Subscribe ONLY to my own private assignment document (zero spoilers!)
  useEffect(() => {
    if (mode !== 'online' || !roomId || !user || !onlineRoom || onlineRoom.status !== 'drawn') {
      setMyAssignment(null);
      return;
    }
    if (!onlineRoom.playerIds.includes(user.uid)) {
      setMyAssignment(null);
      return;
    }

    const assignRef = doc(db, 'secret_santa_games', roomId, 'assignments', user.uid);
    const unsub = onSnapshot(
      assignRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PrivateAssignmentDoc;
          setMyAssignment(data);
        } else {
          setMyAssignment(null);
        }
      },
      (err) => {
        setOnlineError(err.message);
      }
    );
    return () => unsub();
  }, [mode, roomId, user, onlineRoom?.status, onlineRoom?.drawNumber, onlineRoom?.playerIds]);

  // Reset local unwrap state when a fresh re-draw occurs
  useEffect(() => {
    if (!onlineRoom) return;
    if (onlineRoom.status === 'waiting') {
      setUnwrappedDrawNumber(0);
      setHideOnlineRecipient(false);
    } else if (
      user &&
      onlineRoom.status === 'drawn' &&
      onlineRoom.revealedIds.includes(user.uid) &&
      unwrappedDrawNumber !== onlineRoom.drawNumber
    ) {
      setUnwrappedDrawNumber(onlineRoom.drawNumber);
    }
  }, [onlineRoom, unwrappedDrawNumber, user]);

  const isOnlineHost = Boolean(onlineRoom && user && onlineRoom.hostId === user.uid);

  const onlineParticipants = useMemo(() => {
    if (!onlineRoom) return [];
    return onlineRoom.playerIds.map((id) => ({
      id,
      name: onlineRoom.playerNames[id] || 'Player',
    }));
  }, [onlineRoom]);

  const onlineFeasibility = useMemo(() => {
    if (!onlineRoom) return { possible: false, reason: '' };
    return checkSecretSantaFeasibility(
      onlineRoom.playerIds,
      onlineRoom.exclusions || [],
      (id) => onlineRoom.playerNames[id] || 'Participant'
    );
  }, [onlineRoom]);

  const handleHostSaveBudget = async () => {
    if (!roomId || !onlineRoom || !isOnlineHost) return;
    const clean = onlineBudgetDraft.trim().slice(0, 40);
    if (clean === (onlineRoom.budget || '')) return;
    try {
      await updateDoc(doc(db, 'secret_santa_games', roomId), {
        budget: clean,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not update budget.');
    }
  };

  const handleHostAddExclusion = async (idA: string, idB: string) => {
    if (!roomId || !onlineRoom || !isOnlineHost) return;
    const next = addExclusionPair(onlineRoom.exclusions || [], idA, idB);
    if (next.length > 60) {
      setOnlineError('Maximum 60 exclusion pairs allowed.');
      return;
    }
    try {
      gameAudio.click();
      await updateDoc(doc(db, 'secret_santa_games', roomId), {
        exclusions: next,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not add exclusion.');
    }
  };

  const handleHostRemoveExclusion = async (idA: string, idB: string) => {
    if (!roomId || !onlineRoom || !isOnlineHost) return;
    const next = removeExclusionPair(onlineRoom.exclusions || [], idA, idB);
    try {
      gameAudio.click();
      await updateDoc(doc(db, 'secret_santa_games', roomId), {
        exclusions: next,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not remove exclusion.');
    }
  };

  const handleHostRemoveWaitingPlayer = async (targetUid: string) => {
    if (!roomId || !onlineRoom || !isOnlineHost || targetUid === onlineRoom.hostId) return;
    const nextIds = onlineRoom.playerIds.filter((id) => id !== targetUid);
    const nextNames = { ...onlineRoom.playerNames };
    delete nextNames[targetUid];
    const nextExclusions = pruneExclusions(onlineRoom.exclusions || [], nextIds);
    try {
      gameAudio.click();
      await updateDoc(doc(db, 'secret_santa_games', roomId), {
        playerIds: nextIds,
        playerNames: nextNames,
        exclusions: nextExclusions,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not remove participant.');
    }
  };

  const handleHostDrawOnline = async () => {
    if (!roomId || !onlineRoom || !isOnlineHost) return;
    setOnlineError(null);
    const pruned = pruneExclusions(onlineRoom.exclusions || [], onlineRoom.playerIds);
    const solved = solveSecretSantaDraw(onlineRoom.playerIds, pruned);
    if (!solved) {
      gameAudio.error();
      setOnlineError(onlineFeasibility.reason || 'No valid draw possible with current exclusions.');
      return;
    }

    setOnlineBusy(true);
    try {
      const nextDrawNumber = Math.min(1000, (onlineRoom.drawNumber || 0) + 1);
      const cleanBudget = onlineBudgetDraft.trim().slice(0, 40);
      const batch = writeBatch(db);

      for (const giverId of onlineRoom.playerIds) {
        const recipientId = solved[giverId];
        const recipientName = (onlineRoom.playerNames[recipientId] || 'Participant').slice(0, 40);
        const assignRef = doc(db, 'secret_santa_games', roomId, 'assignments', giverId);
        batch.set(assignRef, {
          recipientId,
          recipientName,
          drawNumber: nextDrawNumber,
          updatedAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, 'secret_santa_games', roomId), {
        status: 'drawn',
        exclusions: pruned,
        budget: cleanBudget,
        revealedIds: [],
        drawNumber: nextDrawNumber,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      gameAudio.win();
      setUnwrappedDrawNumber(0);
      setHideOnlineRecipient(false);
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Failed to draw names.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleHostBackToLobby = async () => {
    if (!roomId || !onlineRoom || !isOnlineHost) return;
    try {
      gameAudio.click();
      await updateDoc(doc(db, 'secret_santa_games', roomId), {
        status: 'waiting',
        revealedIds: [],
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not return to lobby.');
    }
  };

  const handleUnwrapOnlineMatch = async () => {
    if (!roomId || !onlineRoom || !user || !myAssignment) return;
    gameAudio.win();
    setUnwrappedDrawNumber(onlineRoom.drawNumber);
    setHideOnlineRecipient(false);

    if (!onlineRoom.revealedIds.includes(user.uid)) {
      try {
        await updateDoc(doc(db, 'secret_santa_games', roomId), {
          revealedIds: [...onlineRoom.revealedIds, user.uid],
          updatedAt: serverTimestamp(),
        });
      } catch {
        // non-blocking progress sync
      }
    }
  };

  const handleLeaveOnlineRoom = async () => {
    gameAudio.click();
    if (
      roomId &&
      onlineRoom &&
      user &&
      onlineRoom.status === 'waiting' &&
      onlineRoom.hostId !== user.uid &&
      onlineRoom.playerIds.includes(user.uid)
    ) {
      try {
        const nextIds = onlineRoom.playerIds.filter((id) => id !== user.uid);
        const nextNames = { ...onlineRoom.playerNames };
        delete nextNames[user.uid];
        const nextExclusions = pruneExclusions(onlineRoom.exclusions || [], nextIds);
        await updateDoc(doc(db, 'secret_santa_games', roomId), {
          playerIds: nextIds,
          playerNames: nextNames,
          exclusions: nextExclusions,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // leave locally regardless
      }
    }
    setRoomId(null);
    setOnlineRoom(null);
    setMyAssignment(null);
    setOnlineError(null);
    setUnwrappedDrawNumber(0);
  };

  const isOnlineUnwrapped = Boolean(
    onlineRoom &&
      onlineRoom.status === 'drawn' &&
      myAssignment &&
      myAssignment.drawNumber === onlineRoom.drawNumber &&
      unwrappedDrawNumber === onlineRoom.drawNumber
  );

  const offlineModalGiver = activeRevealModal
    ? offlinePlayers.find((p) => p.id === activeRevealModal.giverId) || null
    : null;
  const offlineModalRecipient =
    activeRevealModal && offlineAssignments
      ? offlinePlayers.find((p) => p.id === offlineAssignments[activeRevealModal.giverId]) || null
      : null;

  return (
    <div className="w-full h-full bg-[#0a0a0c] text-slate-100 flex flex-col overflow-y-auto select-none">
      {/* Compact Header (leaves right clearance for EXIT) */}
      <header className="shrink-0 w-full max-w-3xl mx-auto px-4 pt-5 pb-3 pr-20 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-[0.18em] text-white leading-tight">
            SECRET SANTA
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            {mode === 'offline' ? 'Pass the Phone · One-Time Lock' : 'Private Online Rooms · Zero Spoilers'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#13161d] border border-white/10 p-1">
            <button
              type="button"
              onClick={() => {
                gameAudio.click();
                setMode('offline');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'offline' ? 'bg-rose-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users size={14} />
              <span>Offline</span>
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.click();
                setMode('online');
              }}
              className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'online' ? 'bg-rose-500 text-white' : 'text-slate-400 hover:text-white'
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

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 pb-20 pt-2 flex flex-col">
        {/* ============================================================
            OFFLINE MODE — SETUP
           ============================================================ */}
        {mode === 'offline' && !offlineAssignments && (
          <div className="w-full max-w-xl mx-auto my-auto bg-[#13161d] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">Participants</h2>
                <p className="text-xs text-slate-400">
                  Add {MIN_SANTA_PLAYERS} to {MAX_SANTA_PLAYERS} names for a quick secret draw.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums font-semibold text-rose-300">
                {offlinePlayers.length} / {MAX_SANTA_PLAYERS}
              </span>
            </div>

            {/* Add Participant Form */}
            <form onSubmit={handleAddOfflinePlayer} className="flex items-center gap-2">
              <input
                type="text"
                value={newNameInput}
                onChange={(e) => {
                  setNewNameInput(e.target.value.slice(0, 24));
                  setOfflineError(null);
                }}
                placeholder="Add participant name..."
                maxLength={24}
                className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
              />
              <button
                type="submit"
                disabled={!newNameInput.trim() || offlinePlayers.length >= MAX_SANTA_PLAYERS}
                className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <Plus size={15} />
                <span>Add</span>
              </button>
            </form>

            {/* Participant Chips / Editable List */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
              {offlinePlayers.map((p, idx) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0a0c10] border border-white/10"
                >
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 w-5">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={p.name}
                    maxLength={24}
                    onChange={(e) => {
                      const val = e.target.value.slice(0, 24);
                      setOfflinePlayers((prev) =>
                        prev.map((item) => (item.id === p.id ? { ...item, name: val } : item))
                      );
                    }}
                    className="flex-1 min-w-0 bg-transparent text-sm font-medium text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveOfflinePlayer(p.id)}
                    aria-label={`Remove ${p.name}`}
                    className="h-7 w-7 rounded-lg hover:bg-white/10 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
            </div>

            {/* Optional Budget Limit */}
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <Wallet size={14} className="text-amber-300" />
                <span>Budget Limit (Optional)</span>
              </label>
              <input
                type="text"
                value={offlineBudget}
                onChange={(e) => setOfflineBudget(e.target.value.slice(0, 40))}
                placeholder="e.g. $25, ₹500, or leave blank"
                maxLength={40}
                className="w-full h-10 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
              />
            </div>

            {/* Exclusion Pairs Editor */}
            <SecretSantaExclusions
              participants={offlinePlayers}
              exclusions={offlineExclusions}
              editable
              onAddExclusion={(a, b) => {
                gameAudio.click();
                setOfflineError(null);
                setOfflineExclusions((prev) => addExclusionPair(prev, a, b));
              }}
              onRemoveExclusion={(a, b) => {
                gameAudio.click();
                setOfflineError(null);
                setOfflineExclusions((prev) => removeExclusionPair(prev, a, b));
              }}
            />

            {/* Feasibility / Validation Message */}
            {(offlineError || !offlineFeasibility.possible) && (
              <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-400/30 text-rose-200 text-xs">
                <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-400" />
                <span>{offlineError || offlineFeasibility.reason}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!offlineFeasibility.possible || offlinePlayers.some((p) => !p.name.trim())}
              onClick={handleRunOfflineDraw}
              className="w-full h-12 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Gift size={17} />
              <span>Draw Names</span>
            </button>
          </div>
        )}

        {/* ============================================================
            OFFLINE MODE — ONE-TIME REVEAL BOARD
           ============================================================ */}
        {mode === 'offline' && offlineAssignments && (
          <div className="w-full max-w-2xl mx-auto space-y-4 pt-2">
            {/* Progress & Controls Header */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Tap Your Name to Peek</h2>
                <p className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                  {offlineRevealedIds.length} / {offlinePlayers.length} Revealed
                  {offlineBudget.trim() ? ` · Budget ${offlineBudget.trim()}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunOfflineDraw}
                  className="h-10 px-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 hover:bg-rose-500/25 text-rose-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Shuffle size={14} />
                  <span>Re-Draw</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.click();
                    setOfflineAssignments(null);
                    setOfflineRevealedIds([]);
                    setActiveRevealModal(null);
                  }}
                  className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Settings2 size={14} />
                  <span>Setup</span>
                </button>
              </div>
            </div>

            {/* All Done Celebration Banner */}
            {offlineRevealedIds.length === offlinePlayers.length && (
              <div className="bg-emerald-500/12 border border-emerald-400/35 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-emerald-200 text-sm font-semibold">
                  <Sparkles size={18} className="text-emerald-400 shrink-0" />
                  <span>Everyone has seen their match! Ready for the gift exchange.</span>
                </div>
              </div>
            )}

            {/* Participant Tap Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {offlinePlayers.map((p) => {
                const seen = offlineRevealedIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={seen}
                    onClick={() => handleOfflineCardTap(p.id)}
                    className={`min-h-[96px] p-4 rounded-2xl border text-left flex flex-col justify-between transition-all ${
                      seen
                        ? 'bg-[#101319] border-white/5 opacity-40 cursor-not-allowed'
                        : 'bg-[#13161d] border-white/15 hover:border-rose-400/60 hover:bg-[#191d28] cursor-pointer shadow-lg'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      {seen ? (
                        <CheckCircle2 size={18} className="text-emerald-400" />
                      ) : (
                        <Gift size={18} className="text-rose-400" />
                      )}
                      {seen && <Lock size={13} className="text-slate-500" />}
                    </div>
                    <div className="mt-3">
                      <div className="text-sm sm:text-base font-bold text-white truncate">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {seen ? 'Revealed · Locked' : 'Tap to view'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ============================================================
            ONLINE MODE — CREATE / JOIN
           ============================================================ */}
        {mode === 'online' && !roomId && (
          <div className="w-full max-w-lg mx-auto my-auto">
            <DaylightOnlinePanel
              accentBgClass="bg-rose-500 text-white"
              accentHoverClass="hover:bg-rose-400"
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

        {/* ============================================================
            ONLINE MODE — WAITING LOBBY
           ============================================================ */}
        {mode === 'online' && roomId && onlineRoom && onlineRoom.status === 'waiting' && (
          <div className="w-full max-w-xl mx-auto my-auto space-y-4">
            <RoomCodeBar roomId={roomId} gameKey="secretsanta" />

            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">Secret Santa Lobby</h2>
                  <p className="text-xs text-slate-400 font-mono tabular-nums">
                    {onlineRoom.playerIds.length} / {MAX_SANTA_PLAYERS} Joined · Min {MIN_SANTA_PLAYERS} to draw
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLeaveOnlineRoom}
                  className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-slate-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Leave</span>
                </button>
              </div>

              {/* Joined Players */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
                {onlineRoom.playerIds.map((pid) => {
                  const isHostSeat = pid === onlineRoom.hostId;
                  const isMe = pid === user?.uid;
                  return (
                    <div
                      key={pid}
                      className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0a0c10] border border-white/10"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Gift size={14} className="text-rose-400 shrink-0" />
                        <span className="text-sm font-semibold text-white truncate">
                          {onlineRoom.playerNames[pid] || 'Player'}
                          {isMe ? ' (You)' : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {isHostSeat ? 'Host' : 'Ready'}
                        </span>
                        {isOnlineHost && !isHostSeat && (
                          <button
                            type="button"
                            onClick={() => handleHostRemoveWaitingPlayer(pid)}
                            aria-label={`Remove ${onlineRoom.playerNames[pid]}`}
                            className="h-6 w-6 rounded hover:bg-white/10 text-slate-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Budget Limit */}
              {isOnlineHost ? (
                <div className="pt-3 border-t border-white/10 space-y-1.5">
                  <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <Wallet size={14} className="text-amber-300" />
                    <span>Budget Limit (Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={onlineBudgetDraft}
                    onChange={(e) => setOnlineBudgetDraft(e.target.value.slice(0, 40))}
                    onBlur={handleHostSaveBudget}
                    placeholder="e.g. $25, ₹500, or leave blank"
                    maxLength={40}
                    className="w-full h-10 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
                  />
                </div>
              ) : onlineRoom.budget ? (
                <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-slate-400 uppercase tracking-wider font-semibold">
                    <Wallet size={14} className="text-amber-300" />
                    Budget Limit
                  </span>
                  <span className="font-mono font-bold text-amber-300">{onlineRoom.budget}</span>
                </div>
              ) : null}

              {/* Exclusions */}
              <SecretSantaExclusions
                participants={onlineParticipants}
                exclusions={onlineRoom.exclusions || []}
                editable={isOnlineHost}
                onAddExclusion={handleHostAddExclusion}
                onRemoveExclusion={handleHostRemoveExclusion}
              />

              {(onlineError || (isOnlineHost && !onlineFeasibility.possible)) && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-400/30 text-rose-200 text-xs">
                  <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-400" />
                  <span>{onlineError || onlineFeasibility.reason}</span>
                </div>
              )}

              {isOnlineHost ? (
                <button
                  type="button"
                  disabled={onlineBusy || !onlineFeasibility.possible}
                  onClick={handleHostDrawOnline}
                  className="w-full h-12 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Gift size={17} />
                  <span>{onlineBusy ? 'Drawing...' : 'Draw Names'}</span>
                </button>
              ) : (
                <div className="h-11 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs font-medium flex items-center justify-center">
                  Waiting for host to draw names...
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================
            ONLINE MODE — DRAWN / PRIVATE UNWRAP VIEW
           ============================================================ */}
        {mode === 'online' && roomId && onlineRoom && onlineRoom.status === 'drawn' && (
          <div className="w-full max-w-xl mx-auto space-y-4 pt-1">
            <RoomCodeBar roomId={roomId} gameKey="secretsanta" />

            {/* Personal Private Match Card */}
            <div className="bg-[#13161d] border border-rose-400/30 rounded-2xl p-6 text-center space-y-5 shadow-2xl">
              <div className="space-y-1">
                <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-rose-300 font-semibold">
                  Draw #{onlineRoom.drawNumber}
                  {onlineRoom.budget ? ` · Budget ${onlineRoom.budget}` : ''}
                </p>
                <h2 className="text-lg font-bold text-white">Your Private Assignment</h2>
              </div>

              {!isOnlineUnwrapped ? (
                <div className="py-6 px-4 rounded-2xl bg-[#0a0c10] border border-white/10 space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-400 flex items-center justify-center">
                    <Gift size={32} />
                  </div>
                  <p className="text-xs text-slate-400 max-w-xs mx-auto">
                    Only you can see this card—nobody else in the room (not even the host) can view your recipient.
                  </p>
                  <button
                    type="button"
                    disabled={!myAssignment || myAssignment.drawNumber !== onlineRoom.drawNumber}
                    onClick={handleUnwrapOnlineMatch}
                    className="h-12 px-6 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-45 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Sparkles size={16} />
                    <span>
                      {myAssignment && myAssignment.drawNumber === onlineRoom.drawNumber
                        ? 'Unwrap My Recipient'
                        : 'Preparing your draw...'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="py-6 px-5 rounded-2xl bg-gradient-to-b from-rose-500/15 to-[#0a0c10] border border-rose-400/40 space-y-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-rose-300 font-semibold">
                    You are Secret Santa for
                  </p>

                  {hideOnlineRecipient ? (
                    <div className="py-3 text-2xl sm:text-3xl font-mono font-bold tracking-[0.25em] text-slate-500">
                      •••••••
                    </div>
                  ) : (
                    <div className="py-2 text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                      {myAssignment?.recipientName}
                    </div>
                  )}

                  {onlineRoom.budget && (
                    <p className="text-xs font-mono text-amber-300">
                      Suggested Budget: {onlineRoom.budget}
                    </p>
                  )}

                  <div className="pt-1 flex justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.click();
                        setHideOnlineRecipient((h) => !h);
                      }}
                      className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {hideOnlineRecipient ? <Eye size={14} /> : <EyeOff size={14} />}
                      <span>{hideOnlineRecipient ? 'Show Name' : 'Hide Screen'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Live Room Reveal Progress */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Room Progress
                </span>
                <span className="text-xs font-mono tabular-nums text-emerald-400 font-semibold">
                  {onlineRoom.revealedIds.length} / {onlineRoom.playerIds.length} Unwrapped
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {onlineRoom.playerIds.map((pid) => {
                  const unwrapped = onlineRoom.revealedIds.includes(pid);
                  return (
                    <div
                      key={pid}
                      className="px-3 py-2 rounded-xl bg-[#0a0c10] border border-white/10 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-slate-200 truncate">
                        {onlineRoom.playerNames[pid] || 'Player'}
                      </span>
                      {unwrapped ? (
                        <Check size={14} className="text-emerald-400 shrink-0" />
                      ) : (
                        <span className="text-[10px] text-slate-500 shrink-0">Sealed</span>
                      )}
                    </div>
                  );
                })}
              </div>

              {onlineError && (
                <p className="text-xs text-rose-300 bg-rose-500/12 border border-rose-400/30 rounded-xl px-3 py-2">
                  {onlineError}
                </p>
              )}

              {/* Host & Leave Actions */}
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                {isOnlineHost ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={onlineBusy}
                      onClick={handleHostDrawOnline}
                      className="h-10 px-3.5 rounded-xl bg-rose-500/15 border border-rose-400/35 hover:bg-rose-500/25 disabled:opacity-45 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Shuffle size={14} />
                      <span>Re-Draw</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleHostBackToLobby}
                      className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw size={14} />
                      <span>Back to Lobby</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-500">Host can re-draw anytime.</span>
                )}

                <button
                  type="button"
                  onClick={handleLeaveOnlineRoom}
                  className="h-10 px-3.5 rounded-xl bg-white/8 hover:bg-white/15 text-slate-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut size={13} />
                  <span>Leave</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ============================================================
          OFFLINE TWO-STEP ANTI-PEEK REVEAL MODAL
         ============================================================ */}
      {activeRevealModal && offlineModalGiver && offlineModalRecipient && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#13161d] border border-white/15 rounded-2xl p-6 text-center space-y-5 shadow-2xl">
            {activeRevealModal.step === 'confirm' ? (
              <>
                <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-400 flex items-center justify-center">
                  <Gift size={28} />
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-400 font-semibold">
                    Pass the Device
                  </p>
                  <h3 className="text-2xl font-extrabold text-white">
                    Are you {offlineModalGiver.name}?
                  </h3>
                  <p className="text-xs text-slate-400">
                    Make sure nobody else is looking. Once you close your match, your card will lock.
                  </p>
                </div>
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleOfflineConfirmReveal}
                    className="w-full h-12 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Eye size={16} />
                    <span>Reveal My Recipient</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveRevealModal(null)}
                    className="w-full h-10 rounded-xl bg-white/8 hover:bg-white/15 text-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <p className="text-xs uppercase tracking-[0.18em] text-rose-300 font-semibold">
                    {offlineModalGiver.name}, you are Secret Santa for
                  </p>
                </div>
                <div className="py-6 px-4 rounded-2xl bg-gradient-to-b from-rose-500/20 to-[#0a0c10] border border-rose-400/40 space-y-2">
                  <div className="text-3xl font-extrabold tracking-tight text-white">
                    {offlineModalRecipient.name}
                  </div>
                  {offlineBudget.trim() && (
                    <p className="text-xs font-mono text-amber-300">
                      Budget: {offlineBudget.trim()}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleOfflineFinishReveal}
                  className="w-full h-12 rounded-xl bg-white hover:bg-slate-200 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Lock size={15} />
                  <span>Got It &amp; Lock Card</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

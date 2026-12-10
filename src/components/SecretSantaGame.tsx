import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Gift,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Shuffle,
  Sparkles,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import {
  GoogleAuthProvider,
  getRedirectResult,
  signInAnonymously,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  Timestamp,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { useTabletopAuth } from './DaylightOnlinePanel';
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
  revealAt?: Timestamp;
}

interface PrivateAssignmentDoc {
  recipientId: string;
  recipientName: string;
  drawNumber: number;
}

const OFFLINE_STORAGE_KEY = 'arcadia_secret_santa_offline_v1';
const OPEN_ROOM_ID = 'open_secret_santa';
const HOST_EMAIL = 'bmwaghela2611@gmail.com';
// Default fallback if the host hasn't customized a reveal schedule yet (matches Firestore rules)
const DEFAULT_REVEAL_DATE = new Date(Date.UTC(2026, 11, 13, 0, 0, 0));

async function sha256Hex(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(`arcadia_santa_host_v1:${raw.trim()}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function parseDateTimeLocalValue(val: string): Date | null {
  if (!val || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) return null;
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatRevealDateTime(date: Date): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days}d ${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  }
  return `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
}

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

  // Online Open Waitlist state
  const { user, alias, setAlias, authReady, ensureSignedIn } = useTabletopAuth();
  const [onlineRoom, setOnlineRoom] = useState<OnlineSantaRoom | null>(null);
  const [onlineLoading, setOnlineLoading] = useState(true);
  const [myAssignment, setMyAssignment] = useState<PrivateAssignmentDoc | null>(null);
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineBudgetDraft, setOnlineBudgetDraft] = useState<string>('');
  const [showOnlineOptions, setShowOnlineOptions] = useState(false);
  const [unwrappedDrawNumber, setUnwrappedDrawNumber] = useState<number>(0);
  const [hideOnlineRecipient, setHideOnlineRecipient] = useState<boolean>(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [revealDateDraft, setRevealDateDraft] = useState<string>(() =>
    toDateTimeLocalValue(DEFAULT_REVEAL_DATE)
  );
  const [hostAuthBusy, setHostAuthBusy] = useState(false);
  const [scheduleSaved, setScheduleSaved] = useState(false);
  const [hostClaimStatus, setHostClaimStatus] = useState<{
    claimed: boolean;
    ownerUid: string;
  } | null>(null);
  const [showHostUnlockForm, setShowHostUnlockForm] = useState(false);
  const [hostPassphraseDraft, setHostPassphraseDraft] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const budgetFocusedRef = useRef(false);
  const revealInputFocusedRef = useRef(false);
  const anonInitRef = useRef(false);

  // Persist offline setup changes
  useEffect(() => {
    saveOfflineSetup({
      participants: offlinePlayers,
      exclusions: offlineExclusions,
      budget: offlineBudget,
    });
  }, [offlinePlayers, offlineExclusions, offlineBudget]);

  // Complete any pending Google redirect sign-in on mount
  useEffect(() => {
    getRedirectResult(auth).catch(() => {
      // ignore non-redirect loads
    });
  }, []);

  // Live 1-second countdown ticker while in Online mode
  useEffect(() => {
    if (mode !== 'online') return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [mode]);

  const activeRevealDate = useMemo(() => {
    if (onlineRoom?.revealAt && typeof onlineRoom.revealAt.toDate === 'function') {
      return onlineRoom.revealAt.toDate();
    }
    return DEFAULT_REVEAL_DATE;
  }, [onlineRoom?.revealAt]);

  const revealDateLabel = useMemo(() => formatRevealDateTime(activeRevealDate), [activeRevealDate]);
  const msUntilUnlock = Math.max(0, activeRevealDate.getTime() - nowMs);
  const isRevealUnlocked = nowMs >= activeRevealDate.getTime();
  const countdownText = useMemo(() => formatCountdown(msUntilUnlock), [msUntilUnlock]);

  const isVerifiedGoogleHost = Boolean(
    user &&
      !user.isAnonymous &&
      user.email?.toLowerCase() === HOST_EMAIL &&
      user.emailVerified
  );
  const isPassphraseHost = Boolean(
    user && hostClaimStatus?.claimed && hostClaimStatus.ownerUid === user.uid
  );
  const isVerifiedHost = isVerifiedGoogleHost || isPassphraseHost;
  const isNonHostGoogleUser = Boolean(user && !user.isAnonymous && !isVerifiedGoogleHost);

  // Sync the host date-time picker draft when Firestore updates (unless actively editing)
  useEffect(() => {
    if (!revealInputFocusedRef.current) {
      setRevealDateDraft(toDateTimeLocalValue(activeRevealDate));
    }
  }, [activeRevealDate]);

  // Quietly authenticate anonymously when entering Online mode so waitlist loads immediately
  useEffect(() => {
    if (mode !== 'online' || !authReady || user || anonInitRef.current) return;
    anonInitRef.current = true;
    signInAnonymously(auth).catch((err) => {
      anonInitRef.current = false;
      setOnlineLoading(false);
      setOnlineError(err instanceof Error ? err.message : 'Could not connect to waitlist.');
    });
  }, [authReady, mode, user]);

  // Subscribe to public host-claim status (contains only claimed flag + ownerUid, never any secret)
  useEffect(() => {
    if (mode !== 'online' || !user) return;
    const statusRef = doc(db, 'secret_santa_host', 'status');
    const unsub = onSnapshot(
      statusRef,
      (snap) => {
        if (!snap.exists()) {
          setHostClaimStatus({ claimed: false, ownerUid: '' });
          return;
        }
        const data = snap.data() as { claimed?: boolean; ownerUid?: string };
        setHostClaimStatus({
          claimed: Boolean(data.claimed),
          ownerUid: data.ownerUid || '',
        });
      },
      () => {
        setHostClaimStatus({ claimed: false, ownerUid: '' });
      }
    );
    return () => unsub();
  }, [mode, user]);

  // Subscribe to the single shared Open Secret Santa waitlist document
  useEffect(() => {
    if (mode !== 'online' || !user) return;
    setOnlineLoading(true);
    const roomRef = doc(db, 'secret_santa_games', OPEN_ROOM_ID);
    const unsub = onSnapshot(
      roomRef,
      (snap) => {
        setOnlineLoading(false);
        if (!snap.exists()) {
          setOnlineRoom(null);
          if (!budgetFocusedRef.current) {
            setOnlineBudgetDraft('');
          }
          return;
        }
        const data = snap.data() as OnlineSantaRoom;
        setOnlineRoom(data);
        if (!budgetFocusedRef.current) {
          setOnlineBudgetDraft(data.budget || '');
        }
      },
      (err) => {
        setOnlineLoading(false);
        setOnlineError(err.message);
      }
    );
    return () => unsub();
  }, [mode, user]);

  // Subscribe ONLY to my own private assignment document once drawn at/after revealAt
  useEffect(() => {
    if (
      mode !== 'online' ||
      !user ||
      !onlineRoom ||
      onlineRoom.status !== 'drawn' ||
      !isRevealUnlocked ||
      !onlineRoom.playerIds.includes(user.uid)
    ) {
      setMyAssignment(null);
      return;
    }

    const assignRef = doc(db, 'secret_santa_games', OPEN_ROOM_ID, 'assignments', user.uid);
    const unsub = onSnapshot(
      assignRef,
      (snap) => {
        if (snap.exists()) {
          setMyAssignment(snap.data() as PrivateAssignmentDoc);
        } else {
          setMyAssignment(null);
        }
      },
      (err) => {
        if (err.code === 'permission-denied') {
          setOnlineError(
            "Almost there! Server unlock time hasn't arrived yet—please wait a few seconds."
          );
        } else {
          setOnlineError(err.message);
        }
      }
    );
    return () => unsub();
  }, [mode, user, onlineRoom?.status, onlineRoom?.drawNumber, onlineRoom?.playerIds, isRevealUnlocked]);

  // Sync unwrap state if this user already unwrapped earlier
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
  // ONLINE OPEN WAITLIST HANDLERS
  // =====================================
  const waitlistIds = onlineRoom?.playerIds ?? [];
  const waitlistStatus: 'waiting' | 'drawn' = onlineRoom?.status ?? 'waiting';
  const isOnWaitlist = Boolean(user && waitlistIds.includes(user.uid));
  const myWaitlistName = user && onlineRoom ? onlineRoom.playerNames[user.uid] || alias : alias;

  const onlineParticipants = useMemo(() => {
    if (!onlineRoom) return [];
    return onlineRoom.playerIds.map((id) => ({
      id,
      name: onlineRoom.playerNames[id] || 'Participant',
    }));
  }, [onlineRoom]);

  const onlineFeasibility = useMemo(() => {
    return checkSecretSantaFeasibility(
      waitlistIds,
      onlineRoom?.exclusions || [],
      (id) => onlineRoom?.playerNames[id] || 'Participant'
    );
  }, [onlineRoom, waitlistIds]);

  const handleJoinOpenWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = alias.trim().slice(0, 24);
    if (!clean) {
      setOnlineError('Please enter your name to join the waitlist.');
      gameAudio.error();
      return;
    }

    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const { uid, name } = await ensureSignedIn(clean);
      const roomRef = doc(db, 'secret_santa_games', OPEN_ROOM_ID);

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) {
          tx.set(roomRef, {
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
          return;
        }

        const data = snap.data() as OnlineSantaRoom;
        if (data.status !== 'waiting') {
          throw new Error('Waitlist is closed — Secret Santa names have already been drawn.');
        }
        if (data.playerIds.includes(uid)) {
          return;
        }
        if (data.playerIds.length >= MAX_SANTA_PLAYERS) {
          throw new Error(`Waitlist is full (${MAX_SANTA_PLAYERS} participants max).`);
        }
        const nameTaken = Object.values(data.playerNames || {}).some(
          (existingName) => existingName.trim().toLowerCase() === name.toLowerCase()
        );
        if (nameTaken) {
          throw new Error(`"${name}" is already on the waitlist. Try adding a last initial.`);
        }

        tx.update(roomRef, {
          playerIds: [...data.playerIds, uid],
          playerNames: { ...data.playerNames, [uid]: name },
          updatedAt: serverTimestamp(),
        });
      });

      gameAudio.click();
    } catch (err) {
      gameAudio.error();
      setOnlineError(err instanceof Error ? err.message : 'Could not join the waitlist.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleHostGoogleSignIn = async () => {
    setHostAuthBusy(true);
    setOnlineError(null);
    const startedAt = Date.now();
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      setShowHostUnlockForm(false);
      gameAudio.click();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const elapsed = Date.now() - startedAt;

      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          const provider = new GoogleAuthProvider();
          await signInWithRedirect(auth, provider);
          return;
        } catch {
          setShowHostUnlockForm(true);
          setOnlineError(
            'Google sign-in is blocked in this preview window—use Host Passphrase below to unlock Host Controls right away.'
          );
          return;
        }
      }

      if (code === 'auth/popup-closed-by-user' && elapsed >= 1500) {
        return;
      }

      setShowHostUnlockForm(true);
      if (
        code === 'auth/unauthorized-domain' ||
        code === 'auth/operation-not-allowed' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setOnlineError(
          'Google sign-in is unavailable inside this browser/preview context—use Host Passphrase below to unlock Host Controls immediately.'
        );
      } else {
        setOnlineError(
          `${err instanceof Error ? err.message : 'Could not sign in with Google.'} You can use Host Passphrase below instead.`
        );
      }
    } finally {
      setHostAuthBusy(false);
    }
  };

  const handleHostPassphraseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = hostPassphraseDraft.trim();
    if (trimmed.length < 6) {
      gameAudio.error();
      setOnlineError('Use a host passphrase of at least 6 characters.');
      return;
    }

    setHostAuthBusy(true);
    setOnlineError(null);
    try {
      let activeUser = auth.currentUser;
      if (!activeUser) {
        const cred = await signInAnonymously(auth);
        activeUser = cred.user;
      }

      const pinHash = await sha256Hex(trimmed);
      const vaultRef = doc(db, 'secret_santa_host', 'vault');
      const statusRef = doc(db, 'secret_santa_host', 'status');
      const batch = writeBatch(db);

      if (!hostClaimStatus?.claimed) {
        batch.set(vaultRef, {
          pinHash,
          updatedAt: serverTimestamp(),
        });
        batch.set(statusRef, {
          claimed: true,
          ownerUid: activeUser.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(vaultRef, {
          pinHash,
          updatedAt: serverTimestamp(),
        });
        batch.update(statusRef, {
          claimed: true,
          ownerUid: activeUser.uid,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setHostPassphraseDraft('');
      setShowHostUnlockForm(false);
      gameAudio.win();
    } catch (err) {
      gameAudio.error();
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        setOnlineError('Incorrect host passphrase. Please try again.');
      } else {
        setOnlineError(err instanceof Error ? err.message : 'Could not unlock host controls.');
      }
    } finally {
      setHostAuthBusy(false);
    }
  };

  const handleHostSignOut = async () => {
    setHostAuthBusy(true);
    setOnlineError(null);
    setConfirmResetOpen(false);
    try {
      anonInitRef.current = false;
      await signOut(auth);
      gameAudio.click();
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not sign out.');
    } finally {
      setHostAuthBusy(false);
    }
  };

  const handleHostResetWaitlist = async () => {
    if (!user || !isVerifiedHost || !onlineRoom) return;
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      await updateDoc(doc(db, 'secret_santa_games', OPEN_ROOM_ID), {
        status: 'waiting',
        playerIds: [],
        playerNames: {},
        exclusions: [],
        revealedIds: [],
        budget: '',
        revealAt: Timestamp.fromDate(DEFAULT_REVEAL_DATE),
        updatedAt: serverTimestamp(),
      });
      setMyAssignment(null);
      setUnwrappedDrawNumber(0);
      setHideOnlineRecipient(false);
      setConfirmResetOpen(false);
      gameAudio.click();
    } catch (err) {
      gameAudio.error();
      setOnlineError(err instanceof Error ? err.message : 'Could not reset the waitlist.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleHostSaveRevealAt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isVerifiedHost || waitlistStatus !== 'waiting') return;
    const parsed = parseDateTimeLocalValue(revealDateDraft);
    if (!parsed) {
      gameAudio.error();
      setOnlineError('Please choose a valid reveal date and time.');
      return;
    }

    setOnlineBusy(true);
    setOnlineError(null);
    setScheduleSaved(false);
    try {
      const roomRef = doc(db, 'secret_santa_games', OPEN_ROOM_ID);
      const revealTimestamp = Timestamp.fromDate(parsed);

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) {
          tx.set(roomRef, {
            status: 'waiting',
            hostId: user.uid,
            playerIds: [],
            playerNames: {},
            exclusions: [],
            budget: '',
            revealedIds: [],
            drawNumber: 0,
            revealAt: revealTimestamp,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return;
        }
        const data = snap.data() as OnlineSantaRoom;
        if (data.status !== 'waiting') {
          throw new Error('Names have already been drawn, so the schedule is locked.');
        }
        tx.update(roomRef, {
          revealAt: revealTimestamp,
          updatedAt: serverTimestamp(),
        });
      });

      gameAudio.click();
      setScheduleSaved(true);
      window.setTimeout(() => setScheduleSaved(false), 2200);
    } catch (err) {
      gameAudio.error();
      setOnlineError(err instanceof Error ? err.message : 'Could not update reveal schedule.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleExitOpenWaitlist = async () => {
    if (!user || !isOnWaitlist || waitlistStatus !== 'waiting') return;
    setOnlineBusy(true);
    setOnlineError(null);
    try {
      const roomRef = doc(db, 'secret_santa_games', OPEN_ROOM_ID);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data() as OnlineSantaRoom;
        if (data.status !== 'waiting') {
          throw new Error('Names have already been drawn, so the waitlist is now locked.');
        }
        if (!data.playerIds.includes(user.uid)) return;

        const nextIds = data.playerIds.filter((id) => id !== user.uid);
        const nextNames = { ...data.playerNames };
        delete nextNames[user.uid];
        const nextExclusions = pruneExclusions(data.exclusions || [], nextIds);

        tx.update(roomRef, {
          playerIds: nextIds,
          playerNames: nextNames,
          exclusions: nextExclusions,
          updatedAt: serverTimestamp(),
        });
      });
      gameAudio.click();
    } catch (err) {
      gameAudio.error();
      setOnlineError(err instanceof Error ? err.message : 'Could not exit the waitlist.');
    } finally {
      setOnlineBusy(false);
    }
  };

  const canEditOnlineOptions = Boolean(
    onlineRoom && waitlistStatus === 'waiting' && (isOnWaitlist || isVerifiedHost)
  );

  const handleSaveOnlineBudget = async () => {
    if (!onlineRoom || !canEditOnlineOptions) return;
    const clean = onlineBudgetDraft.trim().slice(0, 40);
    if (clean === (onlineRoom.budget || '')) return;
    try {
      await updateDoc(doc(db, 'secret_santa_games', OPEN_ROOM_ID), {
        budget: clean,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not update budget.');
    }
  };

  const handleAddOnlineExclusion = async (idA: string, idB: string) => {
    if (!onlineRoom || !canEditOnlineOptions) return;
    const next = addExclusionPair(onlineRoom.exclusions || [], idA, idB);
    if (next.length > 60) {
      setOnlineError('Maximum 60 exclusion pairs allowed.');
      return;
    }
    try {
      gameAudio.click();
      setOnlineError(null);
      await updateDoc(doc(db, 'secret_santa_games', OPEN_ROOM_ID), {
        exclusions: next,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not add exclusion.');
    }
  };

  const handleRemoveOnlineExclusion = async (idA: string, idB: string) => {
    if (!onlineRoom || !canEditOnlineOptions) return;
    const next = removeExclusionPair(onlineRoom.exclusions || [], idA, idB);
    try {
      gameAudio.click();
      setOnlineError(null);
      await updateDoc(doc(db, 'secret_santa_games', OPEN_ROOM_ID), {
        exclusions: next,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Could not remove exclusion.');
    }
  };

  const handleOpenSecretName = async () => {
    if (!user || !onlineRoom || !isOnWaitlist) return;
    if (!isRevealUnlocked) {
      gameAudio.error();
      setOnlineError(`Secret names unlock on ${revealDateLabel}.`);
      return;
    }

    setOnlineBusy(true);
    setOnlineError(null);

    try {
      if (onlineRoom.status === 'waiting') {
        const roomRef = doc(db, 'secret_santa_games', OPEN_ROOM_ID);
        const committedDrawNumber = await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) {
            throw new Error('Waitlist was not found.');
          }
          const data = snap.data() as OnlineSantaRoom;
          if (!data.playerIds.includes(user.uid)) {
            throw new Error('You are not on the waitlist.');
          }

          if (data.status === 'waiting') {
            if (data.playerIds.length < MIN_SANTA_PLAYERS) {
              throw new Error(`At least ${MIN_SANTA_PLAYERS} participants are required to draw names.`);
            }
            const pruned = pruneExclusions(data.exclusions || [], data.playerIds);
            const solved = solveSecretSantaDraw(data.playerIds, pruned);
            if (!solved) {
              throw new Error('No valid draw is possible with the current exclusion pairs.');
            }
            const nextDrawNumber = Math.min(1000, (data.drawNumber || 0) + 1);

            for (const giverId of data.playerIds) {
              const recipientId = solved[giverId];
              const recipientName = (data.playerNames[recipientId] || 'Participant').slice(0, 40);
              const assignRef = doc(db, 'secret_santa_games', OPEN_ROOM_ID, 'assignments', giverId);
              tx.set(assignRef, {
                recipientId,
                recipientName,
                drawNumber: nextDrawNumber,
                updatedAt: serverTimestamp(),
              });
            }

            tx.update(roomRef, {
              status: 'drawn',
              exclusions: pruned,
              revealedIds: [user.uid],
              drawNumber: nextDrawNumber,
              updatedAt: serverTimestamp(),
            });
            return nextDrawNumber;
          }

          // Another participant committed the reveal draw right before us
          if (!data.revealedIds.includes(user.uid)) {
            tx.update(roomRef, {
              revealedIds: [...data.revealedIds, user.uid],
              updatedAt: serverTimestamp(),
            });
          }
          return data.drawNumber;
        });

        gameAudio.win();
        setUnwrappedDrawNumber(committedDrawNumber);
        setHideOnlineRecipient(false);
      } else {
        // Already drawn — unwrap my private match & record progress
        gameAudio.win();
        setUnwrappedDrawNumber(onlineRoom.drawNumber);
        setHideOnlineRecipient(false);

        if (!onlineRoom.revealedIds.includes(user.uid)) {
          try {
            await updateDoc(doc(db, 'secret_santa_games', OPEN_ROOM_ID), {
              revealedIds: [...onlineRoom.revealedIds, user.uid],
              updatedAt: serverTimestamp(),
            });
          } catch {
            // non-blocking progress sync
          }
        }
      }
    } catch (err) {
      gameAudio.error();
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        setOnlineError(
          "Almost there! Server unlock time hasn't arrived yet—please try again in a few seconds."
        );
      } else {
        setOnlineError(err instanceof Error ? err.message : 'Could not open your secret name yet.');
      }
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      const shareUrl = `${window.location.origin}${window.location.pathname}?game=secretsanta&join=open`;
      await navigator.clipboard.writeText(shareUrl);
      gameAudio.click();
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const isOnlineUnwrapped = Boolean(
    onlineRoom &&
      onlineRoom.status === 'drawn' &&
      isRevealUnlocked &&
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
            {mode === 'offline'
              ? 'Pass the Phone · One-Time Lock'
              : 'Open Waitlist · No Code Needed · Scheduled Reveal'}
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
            ONLINE MODE — OPEN WAITLIST + HOST-SCHEDULED REVEAL
           ============================================================ */}
        {mode === 'online' && (
          <div className="w-full max-w-xl mx-auto my-auto space-y-4">
            {/* Top Status & Countdown Card */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-rose-300">
                    <Gift size={13} />
                    <span>Open Secret Santa Waitlist</span>
                  </div>
                  <h2 className="text-lg font-bold text-white">
                    {isRevealUnlocked
                      ? 'Secret Santa Reveal is Live!'
                      : 'Join or Exit Freely Until Reveal'}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  {copiedInvite ? (
                    <>
                      <Check size={13} className="text-emerald-400" />
                      <span className="text-emerald-300">Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} />
                      <span>Share Link</span>
                    </>
                  )}
                </button>
              </div>

              {/* Countdown / Unlock Strip */}
              <div
                className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-2 ${
                  isRevealUnlocked
                    ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-200'
                    : 'bg-[#0a0c10] border-white/10 text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold min-w-0">
                  <CalendarClock
                    size={16}
                    className={isRevealUnlocked ? 'text-emerald-400 shrink-0' : 'text-rose-400 shrink-0'}
                  />
                  <span className="truncate">
                    {isRevealUnlocked
                      ? `Unlocked · ${revealDateLabel}`
                      : `Unlocks ${revealDateLabel}`}
                  </span>
                </div>
                {!isRevealUnlocked ? (
                  <span className="text-xs sm:text-sm font-mono tabular-nums font-bold text-rose-300 shrink-0">
                    {countdownText}
                  </span>
                ) : (
                  <span className="text-xs font-mono font-bold text-emerald-300 shrink-0">
                    READY TO OPEN
                  </span>
                )}
              </div>

              {/* HOST-ONLY CONTROLS (SCHEDULE PICKER + RESET WAITLIST) */}
              {isVerifiedHost && (
                <div className="rounded-xl bg-amber-500/8 border border-amber-400/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                      <ShieldCheck size={14} className="text-amber-400 shrink-0" />
                      <span>Host Controls</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {onlineRoom && !confirmResetOpen && (
                        <button
                          type="button"
                          disabled={onlineBusy}
                          onClick={() => {
                            gameAudio.click();
                            setConfirmResetOpen(true);
                          }}
                          className="text-[11px] font-semibold text-rose-300 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw size={11} />
                          <span>Reset Waitlist</span>
                        </button>
                      )}
                      {isVerifiedGoogleHost && (
                        <button
                          type="button"
                          disabled={hostAuthBusy}
                          onClick={handleHostSignOut}
                          className="text-[11px] font-semibold text-slate-400 hover:text-white cursor-pointer"
                        >
                          Sign out
                        </button>
                      )}
                    </div>
                  </div>

                  {confirmResetOpen && (
                    <div className="rounded-lg bg-rose-500/12 border border-rose-400/35 p-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-rose-100">
                        Clear all participants &amp; reopen waitlist for Dec 13?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={onlineBusy}
                          onClick={handleHostResetWaitlist}
                          className="h-7 px-2.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Confirm Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetOpen(false)}
                          className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 text-[11px] font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {waitlistStatus === 'waiting' ? (
                    <form
                      onSubmit={handleHostSaveRevealAt}
                      className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                    >
                      <input
                        type="datetime-local"
                        value={revealDateDraft}
                        onFocus={() => {
                          revealInputFocusedRef.current = true;
                        }}
                        onBlur={() => {
                          revealInputFocusedRef.current = false;
                        }}
                        onChange={(e) => {
                          setRevealDateDraft(e.target.value);
                          setScheduleSaved(false);
                          setOnlineError(null);
                        }}
                        className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#0a0c10] border border-white/15 text-xs sm:text-sm font-mono text-white [color-scheme:dark] focus:outline-none focus:border-amber-400"
                      />
                      <button
                        type="submit"
                        disabled={onlineBusy || !revealDateDraft}
                        className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                      >
                        {scheduleSaved ? (
                          <>
                            <Check size={14} />
                            <span>Saved</span>
                          </>
                        ) : (
                          <span>{onlineBusy ? 'Saving...' : 'Save Schedule'}</span>
                        )}
                      </button>
                    </form>
                  ) : (
                    <p className="text-[11px] text-amber-200/80">
                      Names have been drawn. Tap <strong>Reset Waitlist</strong> above whenever you want to clear a test run and reopen the waitlist.
                    </p>
                  )}
                </div>
              )}

              {onlineLoading && !onlineRoom ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Connecting to open waitlist...
                </div>
              ) : (
                <>
                  {/* CASE A: WAITLIST OPEN (status === 'waiting') */}
                  {waitlistStatus === 'waiting' && (
                    <div className="space-y-4">
                      {!isOnWaitlist ? (
                        <form onSubmit={handleJoinOpenWaitlist} className="space-y-2.5">
                          <label className="block text-xs font-semibold text-slate-300">
                            Enter your name to join — no room code needed
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={alias}
                              onChange={(e) => {
                                setAlias(e.target.value.slice(0, 24));
                                setOnlineError(null);
                              }}
                              placeholder="Your name..."
                              maxLength={24}
                              className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
                            />
                            <button
                              type="submit"
                              disabled={onlineBusy || !alias.trim() || waitlistIds.length >= MAX_SANTA_PLAYERS}
                              className="h-11 px-4 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                            >
                              <UserPlus size={15} />
                              <span>{onlineBusy ? 'Joining...' : 'Join Waitlist'}</span>
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <CheckCircle2 size={17} className="text-emerald-400 shrink-0" />
                              <span className="text-sm font-bold text-white truncate">
                                You&apos;re on the waitlist as {myWaitlistName}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={onlineBusy}
                              onClick={handleExitOpenWaitlist}
                              className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                            >
                              <LogOut size={13} />
                              <span>Exit Waitlist</span>
                            </button>
                          </div>

                          <p className="text-xs text-slate-300 leading-relaxed">
                            {isRevealUnlocked
                              ? 'The reveal window is open! Tap below to draw and privately unwrap your Secret Santa recipient.'
                              : `You can freely exit anytime before ${revealDateLabel}. Return on this same browser/device when it unlocks to open your secret name.`}
                          </p>

                          <button
                            type="button"
                            disabled={
                              !isRevealUnlocked ||
                              onlineBusy ||
                              waitlistIds.length < MIN_SANTA_PLAYERS ||
                              !onlineFeasibility.possible
                            }
                            onClick={handleOpenSecretName}
                            className={`w-full h-12 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors ${
                              isRevealUnlocked
                                ? 'bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-white cursor-pointer'
                                : 'bg-white/8 border border-white/10 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            {isRevealUnlocked ? (
                              <>
                                <Sparkles size={16} />
                                <span>
                                  {onlineBusy ? 'Opening...' : 'Open My Secret Name'}
                                </span>
                              </>
                            ) : (
                              <>
                                <Lock size={15} />
                                <span>Locked Until {revealDateLabel}</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* CASE B: DRAWN AT/AFTER REVEAL TIME (status === 'drawn') */}
                  {waitlistStatus === 'drawn' && onlineRoom && (
                    <div className="space-y-4">
                      {!isOnWaitlist ? (
                        <div className="rounded-xl bg-[#0a0c10] border border-white/10 p-5 text-center space-y-2">
                          <Lock size={22} className="mx-auto text-slate-400" />
                          <h3 className="text-sm font-bold text-white">Waitlist Closed</h3>
                          <p className="text-xs text-slate-400 max-w-sm mx-auto">
                            The Secret Santa draw has already started for the {waitlistIds.length} waitlisted participants.
                          </p>
                        </div>
                      ) : !isOnlineUnwrapped ? (
                        <div className="py-6 px-4 rounded-2xl bg-[#0a0c10] border border-rose-400/30 text-center space-y-4">
                          <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-400 flex items-center justify-center">
                            <Gift size={32} />
                          </div>
                          <div className="space-y-1">
                            <h3 className="text-base font-bold text-white">
                              Your Secret Name is Ready!
                            </h3>
                            <p className="text-xs text-slate-400 max-w-xs mx-auto">
                              Only you can view your assigned recipient—nobody else can see it.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={onlineBusy || !isRevealUnlocked}
                            onClick={handleOpenSecretName}
                            className="h-12 px-6 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-45 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                          >
                            <Sparkles size={16} />
                            <span>{onlineBusy ? 'Opening...' : 'Open My Secret Name'}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="py-6 px-5 rounded-2xl bg-gradient-to-b from-rose-500/15 to-[#0a0c10] border border-rose-400/40 text-center space-y-4">
                          <p className="text-xs uppercase tracking-[0.18em] text-rose-300 font-semibold">
                            {myWaitlistName}, you are Secret Santa for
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
                  )}

                  {/* Error / Feasibility Notice */}
                  {(onlineError ||
                    (waitlistStatus === 'waiting' &&
                      isRevealUnlocked &&
                      isOnWaitlist &&
                      !onlineFeasibility.possible)) && (
                    <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-500/12 border border-rose-400/30 text-rose-200 text-xs">
                      <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-400" />
                      <span>{onlineError || onlineFeasibility.reason}</span>
                    </div>
                  )}

                  {/* Subtle Host Unlock Footer (non-host view) */}
                  {!isVerifiedHost && (
                    <div className="pt-2.5 border-t border-white/8 space-y-2.5 text-[11px] text-slate-400">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {isNonHostGoogleUser ? (
                          <>
                            <span className="truncate">
                              Signed in as {user?.email} (not the host email)
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setShowHostUnlockForm((v) => !v)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 font-semibold cursor-pointer"
                              >
                                <KeyRound size={12} className="text-amber-400" />
                                <span>Passphrase</span>
                              </button>
                              <button
                                type="button"
                                disabled={hostAuthBusy}
                                onClick={handleHostSignOut}
                                className="font-semibold text-slate-300 hover:text-white underline cursor-pointer"
                              >
                                Switch
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <span>Only the host can change the schedule or reset.</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={hostAuthBusy}
                                onClick={() => {
                                  gameAudio.click();
                                  setShowHostUnlockForm((v) => !v);
                                  setOnlineError(null);
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 font-semibold transition-colors cursor-pointer"
                              >
                                <KeyRound size={12} className="text-amber-400" />
                                <span>
                                  {hostClaimStatus?.claimed ? 'Host Unlock' : 'Claim Host'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={hostAuthBusy}
                                onClick={handleHostGoogleSignIn}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 font-semibold transition-colors cursor-pointer"
                              >
                                <ShieldCheck size={12} className="text-slate-300" />
                                <span>{hostAuthBusy ? 'Working...' : 'Google'}</span>
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {showHostUnlockForm && (
                        <form
                          onSubmit={handleHostPassphraseSubmit}
                          className="rounded-xl bg-[#0a0c10] border border-amber-400/30 p-3 space-y-2"
                        >
                          <p className="text-[11px] text-amber-200 font-semibold">
                            {hostClaimStatus?.claimed
                              ? 'Enter your Host Passphrase to unlock Host Controls on this device:'
                              : 'First-time setup: create a secret Host Passphrase (min 6 characters) so only you can edit the schedule or reset.'}
                          </p>
                          <div className="flex items-center gap-2">
                            <input
                              type="password"
                              value={hostPassphraseDraft}
                              onChange={(e) => {
                                setHostPassphraseDraft(e.target.value.slice(0, 48));
                                setOnlineError(null);
                              }}
                              placeholder={
                                hostClaimStatus?.claimed
                                  ? 'Enter host passphrase...'
                                  : 'Create secret host passphrase...'
                              }
                              className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#13161d] border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                            />
                            <button
                              type="submit"
                              disabled={hostAuthBusy || hostPassphraseDraft.trim().length < 6}
                              className="h-9 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
                            >
                              {hostAuthBusy
                                ? '...'
                                : hostClaimStatus?.claimed
                                  ? 'Unlock'
                                  : 'Set Host'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Live Waitlist / Participants Roster */}
            <div className="bg-[#13161d] border border-white/10 rounded-2xl p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {waitlistStatus === 'drawn' ? 'Participants' : 'Current Waitlist'}
                  </h3>
                  <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    {waitlistStatus === 'drawn'
                      ? `${onlineRoom?.revealedIds.length ?? 0} / ${waitlistIds.length} Opened`
                      : `${waitlistIds.length} / ${MAX_SANTA_PLAYERS} Joined · Min ${MIN_SANTA_PLAYERS} needed`}
                  </p>
                </div>

                {onlineRoom?.budget && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-400/25 text-amber-300 text-xs font-mono font-semibold">
                    <Wallet size={12} />
                    <span>{onlineRoom.budget}</span>
                  </div>
                )}
              </div>

              {waitlistIds.length === 0 ? (
                <div className="py-6 px-4 rounded-xl bg-[#0a0c10] border border-white/10 text-center text-xs text-slate-400">
                  No one is on the waitlist yet. Enter your name above to be the first!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
                  {waitlistIds.map((pid, idx) => {
                    const isMe = pid === user?.uid;
                    const unwrapped = Boolean(onlineRoom?.revealedIds.includes(pid));
                    return (
                      <div
                        key={pid}
                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                          isMe
                            ? 'bg-rose-500/10 border-rose-400/35'
                            : 'bg-[#0a0c10] border-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 w-5 shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="text-sm font-semibold text-white truncate">
                            {onlineRoom?.playerNames[pid] || 'Participant'}
                            {isMe ? ' (You)' : ''}
                          </span>
                        </div>
                        {waitlistStatus === 'drawn' ? (
                          unwrapped ? (
                            <Check size={14} className="text-emerald-400 shrink-0" />
                          ) : (
                            <span className="text-[10px] text-slate-500 shrink-0">Sealed</span>
                          )
                        ) : (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400 shrink-0">
                            In
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Optional Budget & Exclusions Collapsible Panel while Waiting */}
              {waitlistStatus === 'waiting' && onlineRoom && (waitlistIds.length > 0 || isVerifiedHost) && (
                <div className="pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.click();
                      setShowOnlineOptions((v) => !v);
                    }}
                    className="w-full py-1.5 flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Settings2 size={14} className="text-slate-400" />
                      <span>
                        Optional Budget &amp; Exclusions
                        {(onlineRoom.exclusions?.length ?? 0) > 0
                          ? ` (${onlineRoom.exclusions.length})`
                          : ''}
                      </span>
                    </span>
                    {showOnlineOptions ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>

                  {showOnlineOptions && (
                    <div className="pt-3 space-y-4">
                      {canEditOnlineOptions ? (
                        <div className="space-y-1.5">
                          <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                            <Wallet size={14} className="text-amber-300" />
                            <span>Budget Limit (Optional)</span>
                          </label>
                          <input
                            type="text"
                            value={onlineBudgetDraft}
                            onFocus={() => {
                              budgetFocusedRef.current = true;
                            }}
                            onChange={(e) => setOnlineBudgetDraft(e.target.value.slice(0, 40))}
                            onBlur={() => {
                              budgetFocusedRef.current = false;
                              void handleSaveOnlineBudget();
                            }}
                            placeholder="e.g. $25, ₹500, or leave blank"
                            maxLength={40}
                            className="w-full h-10 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
                          />
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">
                          Join the waitlist above to set a shared gift budget or add exclusion pairs.
                        </p>
                      )}

                      <SecretSantaExclusions
                        participants={onlineParticipants}
                        exclusions={onlineRoom.exclusions || []}
                        editable={canEditOnlineOptions}
                        onAddExclusion={handleAddOnlineExclusion}
                        onRemoveExclusion={handleRemoveOnlineExclusion}
                      />
                    </div>
                  )}
                </div>
              )}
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

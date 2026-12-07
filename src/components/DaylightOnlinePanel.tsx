import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInAnonymously, updateProfile, User } from 'firebase/auth';
import { ArrowRight, Check, Copy, Link2, Plus, Wifi } from 'lucide-react';
import { auth } from '../firebase';

const ALIAS_STORAGE_KEY = 'arcadia_tabletop_alias_v1';

export function getSavedTabletopAlias(): string {
  try {
    return localStorage.getItem(ALIAS_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveTabletopAlias(alias: string): void {
  try {
    localStorage.setItem(ALIAS_STORAGE_KEY, alias.trim().slice(0, 24));
  } catch {
    // ignore storage errors
  }
}

export function generateRoomCode(): string {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function useTabletopAuth() {
  const [user, setUser] = useState<User | null>(() => auth.currentUser);
  const [alias, setAlias] = useState<string>(() => auth.currentUser?.displayName || getSavedTabletopAlias());
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u?.displayName) {
        setAlias((prev) => prev || u.displayName || '');
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const ensureSignedIn = async (desiredName: string): Promise<{ uid: string; name: string }> => {
    const cleanName = desiredName.trim().slice(0, 24) || 'Player';
    saveTabletopAlias(cleanName);
    setAlias(cleanName);

    let activeUser = auth.currentUser;
    if (!activeUser) {
      const cred = await signInAnonymously(auth);
      activeUser = cred.user;
    }
    if (activeUser.displayName !== cleanName) {
      try {
        await updateProfile(activeUser, { displayName: cleanName });
      } catch {
        // non-blocking
      }
    }
    setUser(activeUser);
    return { uid: activeUser.uid, name: cleanName };
  };

  return { user, alias, setAlias, authReady, ensureSignedIn };
}

interface DaylightOnlinePanelProps {
  accentBgClass?: string;
  accentHoverClass?: string;
  alias: string;
  onAliasChange: (val: string) => void;
  initialJoinCode?: string | null;
  busy: boolean;
  error: string | null;
  onCreateRoom: (alias: string) => void;
  onJoinRoom: (code: string, alias: string) => void;
  extraLobbyOptions?: React.ReactNode;
  createLabel?: string;
}

export const DaylightOnlinePanel: React.FC<DaylightOnlinePanelProps> = ({
  accentBgClass = 'bg-white text-slate-950',
  accentHoverClass = 'hover:bg-slate-200',
  alias,
  onAliasChange,
  initialJoinCode,
  busy,
  error,
  onCreateRoom,
  onJoinRoom,
  extraLobbyOptions,
  createLabel = 'Create New Room',
}) => {
  const [joinCode, setJoinCode] = useState(initialJoinCode || '');

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode.replace(/\D/g, '').slice(0, 6));
    }
  }, [initialJoinCode]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom(alias.trim() || 'Player 1');
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length < 4) return;
    onJoinRoom(cleaned, alias.trim() || 'Player 2');
  };

  return (
    <div className="bg-[#13161d] border border-white/10 rounded-2xl shadow-xl p-5 sm:p-6 space-y-5">
      <div className="flex items-center gap-2.5 text-white">
        <Wifi size={18} className="text-sky-400 shrink-0" />
        <div>
          <h2 className="text-base font-bold leading-tight">Online Multiplayer Room</h2>
          <p className="text-xs text-slate-400">Create a private 6-digit room or join with a friend&apos;s code.</p>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          Your Display Name
        </label>
        <input
          type="text"
          value={alias}
          onChange={(e) => onAliasChange(e.target.value.slice(0, 24))}
          placeholder="Enter your name"
          maxLength={24}
          className="w-full h-11 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-white placeholder:text-slate-500 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-sky-400/35 focus:border-sky-400 transition-colors"
        />
      </div>

      {extraLobbyOptions}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
        <form onSubmit={handleCreate} className="flex flex-col">
          <button
            type="submit"
            disabled={busy}
            className={`w-full h-11 px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer ${accentBgClass} ${accentHoverClass}`}
          >
            <Plus size={16} />
            <span>{busy ? 'Setting up...' : createLabel}</span>
          </button>
        </form>

        <form onSubmit={handleJoin} className="flex items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit code"
            maxLength={6}
            className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#0a0c10] border border-white/15 text-white placeholder:text-slate-500 text-sm font-mono-tabular tracking-widest focus:outline-none focus:ring-2 focus:ring-sky-400/35 focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={busy || joinCode.trim().length < 4}
            className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm flex items-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer shrink-0"
          >
            <span>Join</span>
            <ArrowRight size={15} />
          </button>
        </form>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-red-500/15 border border-red-400/30 text-red-300 text-xs font-medium">
          {error}
        </div>
      )}
    </div>
  );
};

interface RoomCodeBarProps {
  roomId: string;
  gameKey: 'battleship' | 'connect4' | 'xo' | 'minigolf' | 'snakesladders' | 'chess' | 'secretsanta';
}

export const RoomCodeBar: React.FC<RoomCodeBarProps> = ({ roomId, gameKey }) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomId);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyInviteLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?game=${gameKey}&join=${roomId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-xl bg-[#13161d] border border-white/10">
      <div className="flex items-center gap-2.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Room Code</span>
        <span className="font-mono-tabular text-lg font-bold tracking-[0.2em] text-white">{roomId}</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={copyCode}
          className="h-9 px-3 rounded-lg bg-white/10 border border-white/15 hover:bg-white/20 text-slate-100 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          {copiedCode ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
          <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
        </button>
        <button
          type="button"
          onClick={copyInviteLink}
          className="h-9 px-3 rounded-lg bg-white hover:bg-slate-200 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          {copiedLink ? <Check size={14} className="text-emerald-600" /> : <Link2 size={14} />}
          <span>{copiedLink ? 'Link Copied' : 'Invite Link'}</span>
        </button>
      </div>
    </div>
  );
};

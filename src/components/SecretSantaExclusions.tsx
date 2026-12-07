import React, { useEffect, useState } from 'react';
import { Ban, Plus, X } from 'lucide-react';
import { ExclusionPair, hasExclusion } from '../utils/secretSantaLogic';

export interface ExclusionParticipant {
  id: string;
  name: string;
}

interface SecretSantaExclusionsProps {
  participants: ExclusionParticipant[];
  exclusions: ExclusionPair[];
  editable: boolean;
  onAddExclusion: (idA: string, idB: string) => void;
  onRemoveExclusion: (idA: string, idB: string) => void;
}

export const SecretSantaExclusions: React.FC<SecretSantaExclusionsProps> = ({
  participants,
  exclusions,
  editable,
  onAddExclusion,
  onRemoveExclusion,
}) => {
  const [firstId, setFirstId] = useState<string>('');
  const [secondId, setSecondId] = useState<string>('');

  useEffect(() => {
    const validIds = new Set(participants.map((p) => p.id));
    if (firstId && !validIds.has(firstId)) setFirstId('');
    if (secondId && !validIds.has(secondId)) setSecondId('');
  }, [participants, firstId, secondId]);

  const getName = (id: string) =>
    participants.find((p) => p.id === id)?.name || 'Participant';

  const canAdd =
    Boolean(firstId) &&
    Boolean(secondId) &&
    firstId !== secondId &&
    !hasExclusion(exclusions, firstId, secondId);

  const handleAdd = () => {
    if (!canAdd) return;
    onAddExclusion(firstId, secondId);
    setFirstId('');
    setSecondId('');
  };

  if (!editable && exclusions.length === 0) return null;

  return (
    <div className="space-y-3 pt-3 border-t border-white/10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Ban size={14} className="text-rose-400" />
          <span>Exclusion Pairs</span>
        </div>
        <span className="text-[11px] text-slate-500">
          {exclusions.length === 0 ? 'Optional · Cannot draw each other' : `${exclusions.length} active`}
        </span>
      </div>

      {editable && participants.length >= 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
          <select
            value={firstId}
            onChange={(e) => setFirstId(e.target.value)}
            aria-label="First participant to exclude"
            className="h-10 px-3 rounded-xl bg-[#0a0c10] border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:border-rose-400"
          >
            <option value="">Select person A</option>
            {participants.map((p) => (
              <option key={p.id} value={p.id} disabled={p.id === secondId}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={secondId}
            onChange={(e) => setSecondId(e.target.value)}
            aria-label="Second participant to exclude"
            className="h-10 px-3 rounded-xl bg-[#0a0c10] border border-white/15 text-xs sm:text-sm text-white focus:outline-none focus:border-rose-400"
          >
            <option value="">Select person B</option>
            {participants.map((p) => (
              <option key={p.id} value={p.id} disabled={p.id === firstId}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!canAdd}
            onClick={handleAdd}
            className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus size={14} />
            <span>Exclude</span>
          </button>
        </div>
      )}

      {exclusions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {exclusions.map((pair) => (
            <div
              key={`${pair.a}-${pair.b}`}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-400/30 text-xs text-rose-200"
            >
              <span className="font-medium">{getName(pair.a)}</span>
              <span className="text-rose-400 font-bold">✕</span>
              <span className="font-medium">{getName(pair.b)}</span>
              {editable && (
                <button
                  type="button"
                  onClick={() => onRemoveExclusion(pair.a, pair.b)}
                  aria-label={`Remove exclusion between ${getName(pair.a)} and ${getName(pair.b)}`}
                  className="ml-0.5 text-rose-300/70 hover:text-white cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

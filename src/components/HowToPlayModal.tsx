import React, { useEffect } from 'react';
import { HelpCircle, Lightbulb, Play, X } from 'lucide-react';
import { HOW_TO_PLAY_GUIDES, HowToPlayGameId } from '../data/howToPlayData';

interface HowToPlayModalProps {
  gameId: HowToPlayGameId;
  open: boolean;
  onClose: () => void;
}

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ gameId, open, onClose }) => {
  const guide = HOW_TO_PLAY_GUIDES[gameId];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open || !guide) return null;

  const isLight = guide.theme === 'light';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 ${
        isLight
          ? 'bg-slate-900/45 backdrop-blur-xs font-tabletop'
          : 'bg-black/80 backdrop-blur-sm font-sans'
      }`}
    >
      <div
        className={`w-full max-w-md rounded-2xl border shadow-2xl overflow-hidden ${
          isLight
            ? 'bg-white border-slate-200 text-slate-900'
            : 'bg-[#0e1015] border-white/15 text-white'
        }`}
      >
        {/* Header */}
        <div
          className={`px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b ${
            isLight ? 'border-slate-100' : 'border-white/10'
          }`}
        >
          <div>
            <p
              className={`text-[11px] font-bold uppercase tracking-[0.2em] ${
                isLight ? 'text-slate-500' : 'text-white/50'
              }`}
            >
              How to Play
            </p>
            <h2
              id="how-to-play-title"
              className={`text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5 ${guide.accentClass}`}
            >
              {guide.title}
            </h2>
            <p
              className={`text-xs sm:text-sm mt-1 ${
                isLight ? 'text-slate-600' : 'text-white/65'
              }`}
            >
              {guide.tagline}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close instructions"
            className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isLight
                ? 'text-slate-400 hover:text-slate-900 hover:bg-slate-100'
                : 'text-white/50 hover:text-white hover:bg-white/10'
            }`}
          >
            <X size={16} />
          </button>
        </div>

        {/* Steps */}
        <div className="px-6 py-5 space-y-4">
          <ol className="space-y-3.5">
            {guide.steps.map((step, idx) => (
              <li key={step.label} className="flex items-start gap-3">
                <span
                  className={`h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 font-mono-tabular ${
                    isLight
                      ? 'bg-slate-100 text-slate-700'
                      : 'bg-white/10 text-white/85'
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="text-sm leading-relaxed">
                  <span
                    className={`font-bold mr-1.5 ${
                      isLight ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    {step.label}:
                  </span>
                  <span className={isLight ? 'text-slate-600' : 'text-white/75'}>
                    {step.text}
                  </span>
                </div>
              </li>
            ))}
          </ol>

          {/* Pro Tip */}
          <div
            className={`rounded-xl px-3.5 py-3 flex items-start gap-2.5 text-xs leading-relaxed ${
              isLight
                ? 'bg-slate-50 border border-slate-200 text-slate-600'
                : 'bg-white/5 border border-white/10 text-white/70'
            }`}
          >
            <Lightbulb
              size={15}
              className={`shrink-0 mt-0.5 ${isLight ? 'text-amber-500' : 'text-amber-400'}`}
            />
            <span>{guide.tip}</span>
          </div>
        </div>

        {/* Action Footer */}
        <div className="px-6 pb-5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className={`w-full h-11 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${guide.buttonClass}`}
          >
            <Play size={15} />
            <span>Got It — Play {guide.title}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface HowToPlayTriggerProps {
  theme: 'dark' | 'light';
  onClick: () => void;
  className?: string;
}

export const HowToPlayTrigger: React.FC<HowToPlayTriggerProps> = ({
  theme,
  onClick,
  className = '',
}) => {
  const isLight = theme === 'light';
  return (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label="How to Play"
      title="How to Play"
      className={`z-50 flex items-center gap-1 text-xs font-semibold tracking-[0.15em] transition-colors cursor-pointer ${
        isLight
          ? 'text-slate-500 hover:text-slate-900'
          : 'text-white/50 hover:text-white'
      } ${className}`}
    >
      <HelpCircle size={14} />
      <span>HOW TO PLAY</span>
    </button>
  );
};

// Lightweight Web Audio API sound cues for tabletop & word games

let sharedAudioCtx: AudioContext | null = null;
const MUTE_STORAGE_KEY = 'arcadia_game_audio_muted_v1';

let audioMuted: boolean = (() => {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
})();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedAudioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playTone(
  freq: number,
  durationMs: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delayMs = 0,
  endFreq?: number
) {
  if (audioMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delayMs / 1000;
    const end = start + durationMs / 1000;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), end);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(end + 0.02);
  } catch {
    // ignore audio playback errors
  }
}

export const gameAudio = {
  isMuted(): boolean {
    return audioMuted;
  },
  setMuted(muted: boolean): void {
    audioMuted = muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  },
  move() {
    playTone(320, 75, 'triangle', 0.07, 0, 220);
  },
  capture() {
    playTone(210, 110, 'sawtooth', 0.07, 0, 120);
    playTone(460, 70, 'triangle', 0.05, 25, 310);
  },
  check() {
    playTone(620, 120, 'triangle', 0.08, 0, 740);
    playTone(880, 140, 'triangle', 0.07, 90);
  },
  error() {
    playTone(185, 110, 'sawtooth', 0.06, 0, 145);
    playTone(155, 120, 'sawtooth', 0.05, 95, 120);
  },
  click() {
    playTone(520, 45, 'sine', 0.05, 0, 620);
  },
  step() {
    playTone(440, 55, 'triangle', 0.055, 0, 510);
  },
  dice() {
    playTone(300, 45, 'square', 0.035, 0, 390);
    playTone(410, 45, 'square', 0.035, 55, 520);
    playTone(540, 65, 'triangle', 0.05, 110, 460);
  },
  ladder() {
    playTone(440, 95, 'triangle', 0.07, 0);
    playTone(554, 95, 'triangle', 0.07, 80);
    playTone(659, 110, 'triangle', 0.075, 160);
    playTone(880, 170, 'sine', 0.08, 240);
  },
  snake() {
    playTone(520, 160, 'sawtooth', 0.055, 0, 290);
    playTone(290, 200, 'sawtooth', 0.055, 130, 140);
  },
  win() {
    playTone(523.25, 120, 'triangle', 0.08, 0);
    playTone(659.25, 120, 'triangle', 0.08, 100);
    playTone(783.99, 130, 'triangle', 0.085, 200);
    playTone(1046.5, 280, 'sine', 0.09, 310);
  },
};

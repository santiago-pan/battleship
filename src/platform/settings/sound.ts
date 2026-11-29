import { useSettings } from './settings-store';

/**
 * Sound effects synthesized with the Web Audio API: original, a few hundred bytes of
 * code and no audio files to download. The AudioContext is created on the first sound,
 * which always follows a user gesture, so browser autoplay rules are respected.
 */

export type SoundName =
  | 'tap'
  | 'join'
  | 'place'
  | 'turn'
  | 'splash'
  | 'hit'
  | 'sunk'
  | 'no'
  | 'win'
  | 'lose';

type Note = [frequency: number, startMs: number, durationMs: number];

const SOUNDS: Record<SoundName, { wave: OscillatorType; notes: Note[] }> = {
  tap: { wave: 'sine', notes: [[660, 0, 50]] },
  join: { wave: 'triangle', notes: [[523, 0, 90], [784, 90, 140]] },
  place: { wave: 'triangle', notes: [[330, 0, 50], [440, 45, 70]] },
  turn: { wave: 'sine', notes: [[587, 0, 90], [880, 100, 160]] },
  splash: { wave: 'sine', notes: [[520, 0, 70], [300, 60, 160]] },
  hit: { wave: 'square', notes: [[196, 0, 70], [131, 60, 150]] },
  sunk: { wave: 'sawtooth', notes: [[262, 0, 90], [196, 90, 110], [131, 200, 300]] },
  no: { wave: 'sine', notes: [[392, 0, 110], [294, 110, 170]] },
  win: { wave: 'triangle', notes: [[523, 0, 110], [659, 110, 110], [784, 220, 110], [1047, 330, 320]] },
  lose: { wave: 'sine', notes: [[392, 0, 160], [330, 160, 160], [262, 320, 320]] },
};

let context: AudioContext | null = null;

export function playSound(name: SoundName): void {
  if (useSettings.getState().muted) return;
  try {
    if (typeof AudioContext === 'undefined') return;
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const { wave, notes } = SOUNDS[name];
    const now = context.currentTime;
    for (const [frequency, startMs, durationMs] of notes) {
      const start = now + startMs / 1000;
      const end = start + durationMs / 1000;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = wave;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(end + 0.02);
    }
  } catch {
    // Audio is decoration; never let it break the game.
  }
}

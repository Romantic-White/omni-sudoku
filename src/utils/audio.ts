/**
 * Warm wood & stone WebAudio synthesizer for gentle, tactile Sudoku feedback.
 * Zero external audio assets required.
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(flag: boolean): void {
    this.enabled = flag;
  }

  private getCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!this.ctx) {
      this.ctx = new Ctor();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
    delay: number = 0
  ): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  /** Soft wooden cell selection tap */
  tap(): void {
    this.playTone(420, 260, 0.045, 0.045, 'sine');
  }

  /** Crisp stone placement click */
  place(): void {
    this.playTone(540, 310, 0.075, 0.09, 'triangle');
    this.playTone(810, 620, 0.04, 0.035, 'sine', 0.005);
  }

  /** Light pencil scratch tick for notes & coloring */
  note(): void {
    this.playTone(760, 520, 0.035, 0.035, 'sine');
  }

  /** Soft brush erase */
  erase(): void {
    this.playTone(300, 170, 0.06, 0.055, 'sine');
  }

  /** Muted wooden knock on rule conflict / wrong digit */
  conflict(): void {
    this.playTone(195, 130, 0.14, 0.09, 'triangle');
    this.playTone(165, 115, 0.13, 0.06, 'sine', 0.04);
  }

  /** Gentle chime for hint or bookmark */
  chime(): void {
    this.playTone(587.33, 587.33, 0.14, 0.06, 'sine');
    this.playTone(880, 880, 0.2, 0.055, 'sine', 0.065);
  }

  /** Crisp jade/wood ascending flourish when completing a row, column, or box */
  unitComplete(): void {
    const notes = [587.33, 739.99, 880];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.22, 0.065, 'triangle', idx * 0.055);
    });
  }

  /** Warm pentatonic marimba arpeggio on victory */
  victory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.34, 0.075, 'triangle', idx * 0.085);
      this.playTone(n * 2, n * 2, 0.18, 0.025, 'sine', idx * 0.085 + 0.01);
    });
  }
}

export const soundEngine = new SoundEngine();

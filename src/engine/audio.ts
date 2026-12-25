// Procedural Web Audio API Engine — Ancient Judean Modal Music (Hijaz / Phrygian) + Tactical Foley SFX
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private muted = false;
  private musicMuted = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private alarmIntensity = 0; // 0 calm, 1 tense, 2 alarm
  private isPlayingMusic = false;

  // D Hijaz scale frequencies (D, Eb, F#, G, A, Bb, C, D) — authentic ancient Near Eastern timbre
  private readonly hijazLow = [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 261.63, 293.66];
  private readonly hijazHigh = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 523.25, 587.33];

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.72;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicMuted ? 0 : 0.25;
    this.musicGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.68;
    this.sfxGain.connect(this.masterGain);
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.72, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMusicMuted(m: boolean): void {
    this.musicMuted = m;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(m ? 0 : 0.25, this.ctx.currentTime, 0.06);
    }
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setAlarmIntensity(level: number): void {
    this.alarmIntensity = level;
  }

  public startMusic(): void {
    this.init();
    if (this.isPlayingMusic || !this.ctx) return;
    this.isPlayingMusic = true;
    const tick = () => {
      if (!this.isPlayingMusic) return;
      this.playMusicBeat();
      const tempoMs = this.alarmIntensity >= 2 ? 240 : this.alarmIntensity === 1 ? 330 : 430;
      this.musicTimer = window.setTimeout(tick, tempoMs);
    };
    tick();
  }

  public stopMusic(): void {
    this.isPlayingMusic = false;
    if (this.musicTimer !== null) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playMusicBeat(): void {
    if (!this.ctx || !this.musicGain || this.muted || this.musicMuted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const step = this.musicStep++;

    // Subtle drone on D2 every 8 steps
    if (step % 8 === 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.value = 73.42; // D2
      filter.type = 'lowpass';
      filter.frequency.value = this.alarmIntensity >= 2 ? 340 : 195;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 3.2);
      osc.connect(filter).connect(gain).connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 3.3);
    }

    // Frame drum (Tof / Darbuka) stealth pulse
    const drumPattern = this.alarmIntensity >= 2
      ? [1, 0.5, 0.9, 0.4, 1, 0.6, 0.85, 0.5]
      : [0.85, 0, 0, 0.35, 0.6, 0, 0.4, 0];
    const drumVel = drumPattern[step % 8];
    if (drumVel > 0) {
      this.playDrumHit(now, drumVel, step % 4 === 0 ? 92 : 155);
    }

    // Subtle desert tambourine/shaker accent on off-beats during tension/alarm
    if (this.alarmIntensity >= 1 && step % 2 === 1) {
      this.playShaker(now, this.alarmIntensity >= 2 ? 0.14 : 0.07);
    }

    // Plucked Oud / Kinnor harp modal motif
    const melodyIdx = [0, -1, 2, 3, 4, -1, 3, 2, 1, -1, 0, 4, 5, 4, 2, 0][step % 16];
    if (melodyIdx >= 0 && (this.alarmIntensity < 2 || step % 2 === 0)) {
      const freq = this.hijazLow[melodyIdx];
      this.playPluckedString(now, freq, 0.23, 1.15);
    }

    // Haunting Ney flute phrase on calm stealth
    if (this.alarmIntensity === 0 && step % 16 === 6) {
      const fluteFreq = this.hijazHigh[(step / 16) % 2 === 0 ? 4 : 2];
      this.playFluteNote(now, fluteFreq, 1.9, 0.15);
    }
  }

  private playShaker(now: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const count = Math.floor(this.ctx.sampleRate * 0.045);
    const buf = this.ctx.createBuffer(1, count, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < count; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(hp).connect(g).connect(this.musicGain);
    src.start(now);
  }

  private playDrumHit(now: number, vel: number, pitch: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.13);
    gain.gain.setValueAtTime(vel * 0.34, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  private playPluckedString(now: number, freq: number, vol: number, dur: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc2.type = 'sawtooth';
    osc.frequency.value = freq;
    osc2.frequency.value = freq * 2.002;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + dur);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(this.musicGain);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + dur + 0.05);
    osc2.stop(now + dur + 0.05);
  }

  private playFluteNote(now: number, freq: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const vib = this.ctx.createOscillator();
    const vibGain = this.ctx.createGain();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    vib.frequency.value = 5.2;
    vibGain.gain.value = 4.5;
    vib.connect(vibGain).connect(osc.frequency);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain).connect(this.musicGain);
    osc.start(now);
    vib.start(now);
    osc.stop(now + dur + 0.05);
    vib.stop(now + dur + 0.05);
  }

  public playSfx(name: string): void {
    this.init();
    if (!this.ctx || !this.sfxGain || this.muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const now = this.ctx.currentTime;

    switch (name) {
      case 'select':
        this.tone(now, 520, 680, 0.07, 'triangle', 0.18);
        break;
      case 'move':
        this.tone(now, 360, 290, 0.06, 'sine', 0.14);
        break;
      case 'crouch':
        this.noiseBurst(now, 0.09, 900, 0.16);
        break;
      case 'stone_throw':
        this.tone(now, 580, 220, 0.14, 'sine', 0.22);
        break;
      case 'stone_hit':
        this.tone(now, 920, 320, 0.09, 'triangle', 0.32);
        this.noiseBurst(now, 0.06, 2200, 0.2);
        break;
      case 'harp': {
        const notes = [293.66, 369.99, 440.0, 587.33];
        notes.forEach((n, idx) => {
          this.tone(now + idx * 0.075, n, n * 0.995, 0.7, 'triangle', 0.24);
        });
        break;
      }
      case 'whistle':
        this.tone(now, 1100, 1480, 0.16, 'sine', 0.2);
        this.tone(now + 0.16, 1480, 1020, 0.22, 'sine', 0.18);
        break;
      case 'takedown':
        this.tone(now, 165, 52, 0.18, 'sine', 0.42);
        this.noiseBurst(now, 0.12, 650, 0.26);
        break;
      case 'dash':
        this.noiseBurst(now, 0.18, 1800, 0.22);
        this.tone(now, 320, 640, 0.15, 'triangle', 0.18);
        break;
      case 'shield':
        this.tone(now, 440, 260, 0.28, 'sawtooth', 0.28);
        this.tone(now, 880, 610, 0.25, 'triangle', 0.22);
        break;
      case 'snare_set':
        this.tone(now, 300, 420, 0.08, 'square', 0.14);
        break;
      case 'snare_snap':
        this.noiseBurst(now, 0.11, 2400, 0.3);
        this.tone(now, 240, 75, 0.18, 'triangle', 0.35);
        break;
      case 'eagle':
        this.tone(now, 1650, 920, 0.42, 'sawtooth', 0.12);
        break;
      case 'torch_out':
        this.noiseBurst(now, 0.26, 2600, 0.24);
        break;
      case 'torch_light':
        this.noiseBurst(now, 0.18, 1200, 0.22);
        this.tone(now, 180, 340, 0.16, 'sine', 0.15);
        break;
      case 'crash':
        this.noiseBurst(now, 0.38, 1400, 0.45);
        this.tone(now, 180, 45, 0.35, 'sawtooth', 0.32);
        break;
      case 'gate':
        this.tone(now, 110, 82, 0.45, 'sawtooth', 0.24);
        this.noiseBurst(now, 0.35, 500, 0.18);
        break;
      case 'suspicious':
        this.tone(now, 380, 510, 0.18, 'triangle', 0.24);
        break;
      case 'spotted':
        this.tone(now, 220, 580, 0.28, 'sawtooth', 0.34);
        break;
      case 'shofar':
        // Authentic ram's horn shofar blast!
        this.tone(now, 265, 395, 0.55, 'sawtooth', 0.34);
        this.tone(now + 0.56, 395, 420, 0.75, 'sawtooth', 0.38);
        break;
      case 'hurt':
        this.tone(now, 190, 75, 0.2, 'sawtooth', 0.35);
        break;
      case 'tactical_on':
        this.tone(now, 440, 293.66, 0.22, 'triangle', 0.22);
        break;
      case 'tactical_go':
        this.tone(now, 293.66, 587.33, 0.24, 'triangle', 0.28);
        break;
      case 'objective': {
        const chord = [293.66, 369.99, 440.0, 587.33];
        chord.forEach((f, i) => this.tone(now + i * 0.08, f, f, 0.45, 'triangle', 0.25));
        break;
      }
      case 'victory': {
        const fanfare = [293.66, 369.99, 440.0, 587.33, 739.99];
        fanfare.forEach((f, i) => this.tone(now + i * 0.11, f, f * 1.004, 0.8, 'triangle', 0.26));
        break;
      }
      case 'defeat': {
        const sad = [293.66, 261.63, 233.08, 185.0];
        sad.forEach((f, i) => this.tone(now + i * 0.18, f, f * 0.98, 0.75, 'sawtooth', 0.16));
        break;
      }
    }
  }

  private tone(
    start: number,
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType,
    vol: number
  ): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + dur);
    }
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + dur + 0.04);
  }

  private noiseBurst(start: number, dur: number, filterFreq: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const sampleCount = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start(start);
  }
}

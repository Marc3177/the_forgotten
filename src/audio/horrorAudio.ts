import {
  INITIAL_P02_AUDIO,
  type P02AudioMixConfig,
} from '../data/p02VisualSliceData.ts';

/**
 * 100% Procedural Web Audio API spatial horror audio engine for The Forgotten.
 * Upgraded for P02 Visual Vertical Slice with tile corridor slap-back footsteps,
 * live acoustic mix controls, fluorescent ballast buzz, pipe drips, and distant ward creaks.
 */
export class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private buzzOsc: OscillatorNode | null = null;
  private buzzGain: GainNode | null = null;
  private muted = false;
  private started = false;
  private mix: P02AudioMixConfig = INITIAL_P02_AUDIO;
  private lastEmfTickAt = 0;
  private lastHeartbeatAt = 0;
  private lastDripAt = 0;
  private lastCreakAt = 0;

  public start(): void {
    if (this.started) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.mix.masterVolume;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Sub-bass architectural room drone (46Hz)
      const drone = ctx.createOscillator();
      drone.type = 'sawtooth';
      drone.frequency.value = 46;
      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 115;
      const dGain = ctx.createGain();
      dGain.gain.value = 0.28 * this.mix.roomDroneGain;
      drone.connect(droneFilter);
      droneFilter.connect(dGain);
      dGain.connect(master);
      drone.start();
      this.droneOsc = drone;
      this.droneGain = dGain;

      // Fluorescent ballast 120Hz hum modulated by live ceiling flicker
      const buzz = ctx.createOscillator();
      buzz.type = 'triangle';
      buzz.frequency.value = 120;
      const buzzFilter = ctx.createBiquadFilter();
      buzzFilter.type = 'bandpass';
      buzzFilter.frequency.value = 240;
      buzzFilter.Q.value = 2.5;
      const bGain = ctx.createGain();
      bGain.gain.value = 0.05 * this.mix.ballastHumGain;
      buzz.connect(buzzFilter);
      buzzFilter.connect(bGain);
      bGain.connect(master);
      buzz.start();
      this.buzzOsc = buzz;
      this.buzzGain = bGain;

      this.started = true;
    } catch {
      // Headless or restricted autoplay contexts fail silently
    }
  }

  public applyMix(mix: P02AudioMixConfig): void {
    this.mix = mix;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : mix.masterVolume, t, 0.05);
    }
    if (this.droneGain) {
      this.droneGain.gain.setTargetAtTime(0.28 * mix.roomDroneGain, t, 0.06);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.mix.masterVolume,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  public updateAmbience(
    flickerFactor: number,
    creatureDist: number,
    emfLevel: number,
    nowMs: number,
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;

    if (this.buzzGain) {
      const targetBuzz = (0.018 + (1 - flickerFactor) * 0.075) * this.mix.ballastHumGain;
      this.buzzGain.gain.setTargetAtTime(targetBuzz, this.ctx.currentTime, 0.05);
    }

    // EMF proximity static click cadence
    if (emfLevel >= 2) {
      const intervalMs = Math.max(110, 820 - emfLevel * 145);
      if (nowMs - this.lastEmfTickAt > intervalMs) {
        this.lastEmfTickAt = nowMs;
        this.playEmfClick(emfLevel);
      }
    }

    // Heartbeat thump when creature closes in
    if (creatureDist < 10.5) {
      const beatMs = Math.max(360, 400 + creatureDist * 70);
      if (nowMs - this.lastHeartbeatAt > beatMs) {
        this.lastHeartbeatAt = nowMs;
        this.playHeartbeat(Math.max(0.15, 1 - creatureDist / 11) * this.mix.heartbeatGain);
      }
    }

    // P02 procedural distant hospital pipe drips & metallic ward creaks
    if (this.mix.distantDripsEnabled) {
      if (nowMs - this.lastDripAt > 5400) {
        this.lastDripAt = nowMs + Math.random() * 2800;
        this.playWaterDrip();
      }
      if (nowMs - this.lastCreakAt > 15500) {
        this.lastCreakAt = nowMs + Math.random() * 6500;
        this.playDistantWardCreak();
      }
    }
  }

  public playFootstep(sprinting: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;

    // Primary linoleum heel impact + slap-back tile corridor echo
    const echoes = [
      { delay: 0, gainMul: 1.0, freqMul: 1.0 },
      { delay: 0.11, gainMul: 0.34 * this.mix.footstepReverbTail, freqMul: 1.12 },
      { delay: 0.23, gainMul: 0.16 * this.mix.footstepReverbTail, freqMul: 0.94 },
    ];

    for (const echo of echoes) {
      if (echo.gainMul < 0.02) continue;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const baseFreq =
        (sprinting ? 108 : 84) * echo.freqMul * (0.93 + Math.random() * 0.14);
      osc.frequency.setValueAtTime(baseFreq, t + echo.delay);
      osc.frequency.exponentialRampToValueAtTime(34, t + echo.delay + 0.08);
      const amp = (sprinting ? 0.24 : 0.13) * echo.gainMul;
      gain.gain.setValueAtTime(amp, t + echo.delay);
      gain.gain.exponentialRampToValueAtTime(0.001, t + echo.delay + 0.095);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + echo.delay);
      osc.stop(t + echo.delay + 0.11);
    }
  }

  public playWaterDrip(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = 860 + Math.random() * 240;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.65, t + 0.055);
    gain.gain.setValueAtTime(0.065, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.1);
  }

  public playDistantWardCreak(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175 + Math.random() * 45, t);
    osc.frequency.linearRampToValueAtTime(118, t + 0.65);
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 4.2;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.075, t + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.75);
  }

  public playFlashlightClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.025);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.035);
  }

  public playScanConfirm(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    [520, 780].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + idx * 0.09);
      gain.gain.setValueAtTime(0.16, t + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.09 + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + idx * 0.09);
      osc.stop(t + idx * 0.09 + 0.24);
    });
  }

  public playDoorSlam(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + 0.22);
    gain.gain.setValueAtTime(0.38, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  public playBreakerTrip(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.52);
    gain.gain.setValueAtTime(0.26, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.56);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.58);
  }

  public playBreathGasp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, t);
    osc.frequency.linearRampToValueAtTime(340, t + 0.14);
    osc.frequency.exponentialRampToValueAtTime(120, t + 0.32);
    filter.type = 'bandpass';
    filter.frequency.value = 680;
    filter.Q.value = 2.4;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.2, t + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  public playLockerCreak(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.16);
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  public playApparitionWhisper(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(175, t + 0.85);
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 5.0;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.95);
  }

  public playBreakerSwitchOn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    // Heavy metallic throw clunk
    const clunk = this.ctx.createOscillator();
    const clunkGain = this.ctx.createGain();
    clunk.type = 'square';
    clunk.frequency.setValueAtTime(220, t);
    clunk.frequency.exponentialRampToValueAtTime(58, t + 0.09);
    clunkGain.gain.setValueAtTime(0.24, t);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    clunk.connect(clunkGain);
    clunkGain.connect(this.masterGain);
    clunk.start(t);
    clunk.stop(t + 0.12);

    // Rising electrical relay hum
    const hum = this.ctx.createOscillator();
    const humGain = this.ctx.createGain();
    hum.type = 'triangle';
    hum.frequency.setValueAtTime(110, t + 0.05);
    hum.frequency.exponentialRampToValueAtTime(260, t + 0.36);
    humGain.gain.setValueAtTime(0.11, t + 0.05);
    humGain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    hum.connect(humGain);
    humGain.connect(this.masterGain);
    hum.start(t + 0.05);
    hum.stop(t + 0.44);
  }

  public playRescueRevive(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    [440, 554.37, 659.25].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const at = t + idx * 0.08;
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.14, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(at);
      osc.stop(at + 0.3);
    });
  }

  public playExtractionUnlock(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    // Magnetic bolt release + clear extraction chime
    [160, 523.25, 783.99].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'sine';
      const at = t + idx * 0.11;
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(idx === 0 ? 0.22 : 0.16, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.38);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(at);
      osc.stop(at + 0.4);
    });
  }

  public playWalkieSquelch(opening: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;

    // Band-limited radio carrier hiss burst
    const bufLen = Math.floor(this.ctx.sampleRate * 0.085);
    const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.35;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 2.8;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.16, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    noiseSrc.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain);
    noiseSrc.start(t);

    // Distinct open/roger radio chirp
    const beep = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    beep.type = 'sine';
    beep.frequency.setValueAtTime(opening ? 1320 : 980, t + 0.025);
    beep.frequency.exponentialRampToValueAtTime(opening ? 1680 : 720, t + 0.085);
    bGain.gain.setValueAtTime(0.11, t + 0.025);
    bGain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    beep.connect(bGain);
    bGain.connect(this.masterGain);
    beep.start(t + 0.025);
    beep.stop(t + 0.1);
  }

  public playProximityVoiceProbe(gainLevel: number, lowPassHz: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const safeGain = Math.max(0.03, Math.min(0.28, gainLevel * 0.25));

    // Two-syllable voice formant cadence filtered through corridor/wall LPF
    [210, 265].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const lpf = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const at = t + idx * 0.14;
      osc.frequency.setValueAtTime(freq, at);
      osc.frequency.linearRampToValueAtTime(freq * 0.88, at + 0.11);
      lpf.type = 'lowpass';
      lpf.frequency.value = Math.max(420, Math.min(18000, lowPassHz));
      g.gain.setValueAtTime(0.001, at);
      g.gain.linearRampToValueAtTime(safeGain, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
      osc.connect(lpf);
      lpf.connect(g);
      g.connect(this.masterGain);
      osc.start(at);
      osc.stop(at + 0.13);
    });
  }

  private playEmfClick(level: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420 + level * 190, t);
    gain.gain.setValueAtTime(0.035 + level * 0.01, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.032);
  }

  private playHeartbeat(intensity: number): void {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 58 : 48, t + offset);
      osc.frequency.exponentialRampToValueAtTime(28, t + offset + 0.12);
      gain.gain.setValueAtTime(0.28 * intensity, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t + offset);
      osc.stop(t + offset + 0.15);
    });
  }

  public dispose(): void {
    try {
      this.droneOsc?.stop();
      this.buzzOsc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore cleanup errors
    }
    this.ctx = null;
    this.masterGain = null;
    this.droneGain = null;
    this.buzzGain = null;
    this.started = false;
  }
}

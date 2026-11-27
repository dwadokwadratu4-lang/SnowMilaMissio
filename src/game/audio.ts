/**
 * Procedural Web Audio API sound engine for Akcja Zima: Michałowice 3D
 * Zero external audio assets: synthesizes diesel engine rumble, blade scraping,
 * reverse warning beeps, car horns, bus air-horn, and blizzard wind.
 */
export class WinterAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private scrapeGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;

  private reverseTimer = 0;
  public muted = false;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);

      // 1. Diesel snowplow engine rumble
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 46;

      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'triangle';
      this.engineSubOsc.frequency.value = 23;

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 140;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.engineOsc.connect(this.engineFilter);
      this.engineSubOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc.start();
      this.engineSubOsc.start();

      // 2. Shared white-noise buffer for blade scraping & gentle winter breeze
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Blade scraping hiss ("szum szurającego lemiesza")
      const scrapeSrc = this.ctx.createBufferSource();
      scrapeSrc.buffer = noiseBuf;
      scrapeSrc.loop = true;
      const scrapeFilter = this.ctx.createBiquadFilter();
      scrapeFilter.type = 'bandpass';
      scrapeFilter.frequency.value = 950;
      scrapeFilter.Q.value = 1.1;
      this.scrapeGain = this.ctx.createGain();
      this.scrapeGain.gain.value = 0;
      scrapeSrc.connect(scrapeFilter);
      scrapeFilter.connect(this.scrapeGain);
      this.scrapeGain.connect(this.masterGain);
      scrapeSrc.start();

      // Gentle winter mountain breeze
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      // Subtle scout drone rotor buzz
      this.droneOsc = this.ctx.createOscillator();
      this.droneOsc.type = 'sawtooth';
      this.droneOsc.frequency.value = 185;
      const droneFilter = this.ctx.createBiquadFilter();
      droneFilter.type = 'bandpass';
      droneFilter.frequency.value = 390;
      droneFilter.Q.value = 2.0;
      this.droneGain = this.ctx.createGain();
      this.droneGain.gain.value = 0;
      this.droneOsc.connect(droneFilter);
      droneFilter.connect(this.droneGain);
      this.droneGain.connect(this.masterGain);
      this.droneOsc.start();

      this.initialized = true;
    } catch {
      // Ignore Web Audio restrictions if unavailable
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.05);
    }
  }

  public updateContinuous(
    delta: number,
    playing: boolean,
    speedAbs: number,
    isReversing: boolean,
    isScraping: boolean,
    droneProximity = 0
  ): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!playing) {
      this.engineGain?.gain.setTargetAtTime(0, now, 0.1);
      this.scrapeGain?.gain.setTargetAtTime(0, now, 0.1);
      this.windGain?.gain.setTargetAtTime(0, now, 0.2);
      this.droneGain?.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    const rpmFactor = Math.min(1, speedAbs / 16);
    const freq = 42 + rpmFactor * 48;
    this.engineOsc?.frequency.setTargetAtTime(freq, now, 0.08);
    this.engineSubOsc?.frequency.setTargetAtTime(freq * 0.5, now, 0.08);
    this.engineFilter?.frequency.setTargetAtTime(125 + rpmFactor * 190, now, 0.08);
    this.engineGain?.gain.setTargetAtTime(0.08 + rpmFactor * 0.11, now, 0.08);

    const targetScrape = isScraping && speedAbs > 1.2 ? Math.min(0.18, 0.04 + rpmFactor * 0.14) : 0;
    this.scrapeGain?.gain.setTargetAtTime(targetScrape, now, 0.06);

    this.windGain?.gain.setTargetAtTime(0.018, now, 0.4);
    this.droneGain?.gain.setTargetAtTime(droneProximity * 0.032, now, 0.12);
    this.droneOsc?.frequency.setTargetAtTime(182 + droneProximity * 26, now, 0.15);

    if (isReversing && speedAbs > 0.4) {
      this.reverseTimer += delta;
      if (this.reverseTimer >= 0.65) {
        this.reverseTimer = 0;
        this.playTone(980, 0.16, 'square', 0.08);
      }
    } else {
      this.reverseTimer = 0.55;
    }
  }

  private playTone(freq: number, duration: number, type: OscillatorType, volume: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private impactCooldown = 0;
  private postHitCooldown = 0;

  public playImpactSound(strength = 1): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = performance.now();
    if (now - this.impactCooldown < 220) return;
    this.impactCooldown = now;

    const vol = Math.min(0.28, 0.1 + strength * 0.12);
    this.playTone(95, 0.16, 'triangle', vol);
    this.playTone(58, 0.2, 'sine', vol * 1.1);
  }

  public playPostHitSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = performance.now();
    if (now - this.postHitCooldown < 110) return;
    this.postHitCooldown = now;

    this.playTone(320, 0.065, 'triangle', 0.14);
    this.playTone(170, 0.08, 'sine', 0.12);
  }

  public playDogBarkSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const triggerBark = (delay: number, pitch: number) => {
      if (!this.ctx || !this.masterGain) return;
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(pitch * 0.72, t);
      osc.frequency.exponentialRampToValueAtTime(pitch, t + 0.045);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.52, t + 0.14);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.17);
    };
    triggerBark(0, 420);
    triggerBark(0.2, 470);
  }

  public playRangerHornSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const playNote = (delay: number, freq: number, dur: number) => {
      if (!this.ctx || !this.masterGain) return;
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 1100;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };
    playNote(0, 440, 0.16);
    playNote(0.18, 554.37, 0.24);
  }

  public playCameraShutterSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    // Crisp two-click mechanical shutter + sci-fi flash charge chirp
    this.playTone(1900, 0.035, 'square', 0.15);
    setTimeout(() => this.playTone(1350, 0.04, 'square', 0.12), 45);
    setTimeout(() => this.playTone(2600, 0.14, 'sine', 0.08), 80);
  }

  private sirenCooldown = 0;

  /**
   * Exact 1.0-second two-tone police-style siren ("syrena dwutonowa" 640Hz / 860Hz)
   */
  public playPoliceSiren1s(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.sirenCooldown < 1100) return;
    this.sirenCooldown = nowMs;

    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    filt.type = 'lowpass';
    filt.frequency.value = 1500;

    // 4 steps x 0.25s = exactly 1.0s two-tone hi-lo pattern
    osc.frequency.setValueAtTime(640, t0);
    osc.frequency.setValueAtTime(860, t0 + 0.25);
    osc.frequency.setValueAtTime(640, t0 + 0.5);
    osc.frequency.setValueAtTime(860, t0 + 0.75);

    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(0.16, t0 + 0.03);
    gain.gain.setValueAtTime(0.16, t0 + 0.94);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.0);

    osc.connect(filt);
    filt.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + 1.02);
  }

  private busHornCooldown = 0;

  public playBusHornSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.busHornCooldown < 2400) return;
    this.busHornCooldown = nowMs;

    const t0 = this.ctx.currentTime;
    for (const freq of [196, 247]) {
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t0);
      filt.type = 'lowpass';
      filt.frequency.value = 820;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.03);
      g.gain.setValueAtTime(0.11, t0 + 0.38);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.48);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.5);
    }
  }

  private bleatCooldown = 0;

  /**
   * Comical sheep/ram vibrato bleat ("Beee!")
   */
  public playSheepBleatSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.bleatCooldown < 350) return;
    this.bleatCooldown = nowMs;

    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(300, t0);
    osc.frequency.linearRampToValueAtTime(255, t0 + 0.42);

    lfo.type = 'sine';
    lfo.frequency.value = 18;
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filt.type = 'bandpass';
    filt.frequency.value = 780;
    filt.Q.value = 1.6;

    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.22, t0 + 0.04);
    g.gain.setValueAtTime(0.18, t0 + 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);

    osc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    lfo.start(t0);
    osc.start(t0);
    lfo.stop(t0 + 0.47);
    osc.stop(t0 + 0.47);
  }

  private bearCooldown = 0;

  /**
   * Deep Karkonosze brown bear growl ("niski pomruk niedźwiedzia")
   */
  public playBearGrowlSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.bearCooldown < 1500) return;
    this.bearCooldown = nowMs;

    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(84, t0);
    osc.frequency.linearRampToValueAtTime(64, t0 + 0.72);

    sub.type = 'triangle';
    sub.frequency.setValueAtTime(42, t0);
    sub.frequency.linearRampToValueAtTime(34, t0 + 0.72);

    lfo.type = 'sine';
    lfo.frequency.value = 24;
    lfoGain.gain.value = 10;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(340, t0);
    filt.frequency.linearRampToValueAtTime(180, t0 + 0.72);

    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.28, t0 + 0.08);
    g.gain.setValueAtTime(0.24, t0 + 0.48);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.78);

    osc.connect(filt);
    sub.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);

    lfo.start(t0);
    osc.start(t0);
    sub.start(t0);
    lfo.stop(t0 + 0.8);
    osc.stop(t0 + 0.8);
    sub.stop(t0 + 0.8);
  }

  private santaCooldown = 0;

  /**
   * Cheerful "Ho, ho, ho!" + sparkling sleigh bells for Santa on motorcycle
   */
  public playSantaHoHoHoSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this.santaCooldown < 2500) return;
    this.santaCooldown = nowMs;

    const ctx = this.ctx;
    const master = this.masterGain;
    const t0 = ctx.currentTime;

    // 3 jovial "Ho!" syllables descending cheerfully
    const hoNotes = [
      { delay: 0.0, fStart: 175, fEnd: 140 },
      { delay: 0.24, fStart: 162, fEnd: 128 },
      { delay: 0.48, fStart: 148, fEnd: 112 },
    ];
    for (const h of hoNotes) {
      const t = t0 + h.delay;
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(h.fStart, t);
      osc.frequency.exponentialRampToValueAtTime(h.fEnd, t + 0.17);

      filt.type = 'bandpass';
      filt.frequency.value = 520;
      filt.Q.value = 2.2;

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);

      osc.connect(filt);
      filt.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.2);
    }

    // Sleigh bells jingle
    const bellFreqs = [2217, 2793, 3322, 2489, 2960, 3520];
    bellFreqs.forEach((bf, idx) => {
      const t = t0 + 0.05 + idx * 0.11;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(bf, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.075, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /**
   * Muffled snowy rustle & thud when shaking snow off a spruce
   */
  public playTreeSnowDropSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t0 = this.ctx.currentTime;
    const bufLen = Math.floor(this.ctx.sampleRate * 0.45);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.45));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(580, t0);
    filt.frequency.exponentialRampToValueAtTime(160, t0 + 0.42);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.44);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(t0);

    this.playTone(92, 0.18, 'sine', 0.14);
  }

  /**
   * Playful springy chime when clicking the Snowman
   */
  public playSnowmanBounceSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, t0);
    osc.frequency.exponentialRampToValueAtTime(680, t0 + 0.14);
    osc.frequency.exponentialRampToValueAtTime(520, t0 + 0.24);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.26);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + 0.28);
  }

  /**
   * Cozy hearth whoosh + warm bell when tapping a cottage
   */
  public playChimneyPuffSound(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const t0 = this.ctx.currentTime;
    const bufLen = Math.floor(this.ctx.sampleRate * 0.35);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(360, t0);
    filt.Q.value = 1.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.14, t0 + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);

    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(t0);

    this.playTone(587.33, 0.22, 'sine', 0.09);
  }

  public playVictoryChime(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.35, 'triangle', 0.16), idx * 120);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}

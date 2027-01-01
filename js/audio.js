/**
 * Procedural Web Audio synthesizer with selectable sound profiles for
 * DIY Ball-Rolling Mechanism:
 * - 'metal' : Tech Metal (refined metallic/industrial synth)
 * - 'crisp' : Crisp (bright, snappy ceramic/clicky transients)
 * - 'heavy' : Heavy (deep, resonant industrial bass & steel thuds)
 * - 'soft'  : Soft (warm, mellow damped wooden/marimba tones)
 * - 'mute'  : Silent
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'diy_ball_rolling_sound_profile_v1';

  const PROFILES = {
    metal: {
      label: 'Tech Metal',
      hitBase: 230,
      hitRand: 95,
      hitOsc1: 'triangle',
      hitOsc2: 'sine',
      hitHarmonic: 2.38,
      hitHarmGain: 0.3,
      hitFilterType: 'bandpass',
      hitFilterFreq: 900,
      hitFilterQ: 2.4,
      hitDecay: 0.09,
      hitVol: 0.34,
      dominoBase: 780,
      dominoRand: 210,
      dominoOsc: 'triangle',
      dominoDecay: 0.038,
      springOsc: 'sawtooth',
      springStart: 155,
      springPeak: 580,
      springEnd: 260,
      springFilter: 1450,
      switchOsc: 'square',
      switchMult: 1.0,
      wireStart: 420,
      wireEnd: 1120,
      whooshStart: 260,
      whooshEnd: 540,
      flagOsc: 'sine',
      flagPeakOsc: 'triangle',
      flagOctave: 1.0,
      tickOsc: 'sine',
      tickMult: 1.0,
    },
    crisp: {
      label: 'Crisp',
      hitBase: 540,
      hitRand: 160,
      hitOsc1: 'sine',
      hitOsc2: 'triangle',
      hitHarmonic: 3.12,
      hitHarmGain: 0.38,
      hitFilterType: 'highpass',
      hitFilterFreq: 680,
      hitFilterQ: 1.4,
      hitDecay: 0.055,
      hitVol: 0.28,
      dominoBase: 1380,
      dominoRand: 320,
      dominoOsc: 'sine',
      dominoDecay: 0.024,
      springOsc: 'triangle',
      springStart: 320,
      springPeak: 1180,
      springEnd: 540,
      springFilter: 3200,
      switchOsc: 'triangle',
      switchMult: 1.45,
      wireStart: 780,
      wireEnd: 1850,
      whooshStart: 440,
      whooshEnd: 920,
      flagOsc: 'sine',
      flagPeakOsc: 'sine',
      flagOctave: 1.25,
      tickOsc: 'triangle',
      tickMult: 1.35,
    },
    heavy: {
      label: 'Heavy',
      hitBase: 92,
      hitRand: 34,
      hitOsc1: 'triangle',
      hitOsc2: 'sawtooth',
      hitHarmonic: 1.52,
      hitHarmGain: 0.26,
      hitFilterType: 'lowpass',
      hitFilterFreq: 420,
      hitFilterQ: 2.2,
      hitDecay: 0.16,
      hitVol: 0.44,
      dominoBase: 320,
      dominoRand: 80,
      dominoOsc: 'triangle',
      dominoDecay: 0.068,
      springOsc: 'sawtooth',
      springStart: 78,
      springPeak: 290,
      springEnd: 120,
      springFilter: 680,
      switchOsc: 'sawtooth',
      switchMult: 0.62,
      wireStart: 190,
      wireEnd: 460,
      whooshStart: 125,
      whooshEnd: 270,
      flagOsc: 'triangle',
      flagPeakOsc: 'sawtooth',
      flagOctave: 0.5,
      tickOsc: 'triangle',
      tickMult: 0.68,
    },
    soft: {
      label: 'Soft',
      hitBase: 195,
      hitRand: 55,
      hitOsc1: 'sine',
      hitOsc2: 'sine',
      hitHarmonic: 2.0,
      hitHarmGain: 0.16,
      hitFilterType: 'lowpass',
      hitFilterFreq: 720,
      hitFilterQ: 0.8,
      hitDecay: 0.085,
      hitVol: 0.24,
      dominoBase: 510,
      dominoRand: 120,
      dominoOsc: 'sine',
      dominoDecay: 0.042,
      springOsc: 'sine',
      springStart: 190,
      springPeak: 460,
      springEnd: 280,
      springFilter: 1100,
      switchOsc: 'sine',
      switchMult: 0.9,
      wireStart: 360,
      wireEnd: 680,
      whooshStart: 210,
      whooshEnd: 380,
      flagOsc: 'sine',
      flagPeakOsc: 'sine',
      flagOctave: 1.0,
      tickOsc: 'sine',
      tickMult: 0.85,
    },
  };

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.profile = this.loadProfile();
      this.lastActiveProfile = this.profile === 'mute' ? 'metal' : this.profile;
      this.enabled = this.profile !== 'mute';
      this.lastImpactTime = 0;
      this.lastDominoTime = 0;
    }

    loadProfile() {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved && (saved === 'mute' || PROFILES[saved])) return saved;
      } catch {}
      return 'metal';
    }

    saveProfile(profile) {
      try {
        localStorage.setItem(STORAGE_KEY, profile);
      } catch {}
    }

    getProfile() {
      return this.profile;
    }

    setProfile(profile) {
      const next = profile === 'mute' || PROFILES[profile] ? profile : 'metal';
      this.profile = next;
      this.enabled = next !== 'mute';
      if (next !== 'mute') {
        this.lastActiveProfile = next;
      }
      this.saveProfile(next);
      return next;
    }

    toggleMute() {
      if (this.profile === 'mute') {
        return this.setProfile(this.lastActiveProfile || 'metal');
      }
      return this.setProfile('mute');
    }

    setEnabled(val) {
      if (!val) this.setProfile('mute');
      else this.setProfile(this.lastActiveProfile || 'metal');
    }

    cfg() {
      return PROFILES[this.profile] || PROFILES.metal;
    }

    ensureContext() {
      if (!this.enabled || this.profile === 'mute') return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    unlock() {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    /** Short characteristic preview when user selects a sound profile */
    playProfilePreview() {
      if (!this.enabled) return;
      this.lastImpactTime = 0;
      this.playMetalHit(0.65);
    }

    /** Impact sound scaled by velocity and active audio profile */
    playMetalHit(intensity = 0.5) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      if (now - this.lastImpactTime < 0.03) return;
      this.lastImpactTime = now;

      const c = this.cfg();
      const vol = Math.min(0.45, Math.max(0.04, intensity * c.hitVol));
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      const base = c.hitBase + Math.random() * c.hitRand + intensity * (c.hitBase * 0.4);
      osc.type = c.hitOsc1;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, base * 0.46), now + c.hitDecay * 0.72);

      osc2.type = c.hitOsc2;
      osc2.frequency.setValueAtTime(base * c.hitHarmonic, now);

      filter.type = c.hitFilterType;
      filter.frequency.setValueAtTime(c.hitFilterFreq, now);
      filter.Q.setValueAtTime(c.hitFilterQ, now);

      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + c.hitDecay);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(c.hitHarmGain, now);

      osc.connect(filter);
      osc2.connect(g2);
      g2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc2.start(now);
      osc.stop(now + c.hitDecay + 0.01);
      osc2.stop(now + c.hitDecay + 0.01);
    }

    /** Domino clack scaled by active profile */
    playDominoClick(intensity = 0.5) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      if (now - this.lastDominoTime < 0.022) return;
      this.lastDominoTime = now;

      const c = this.cfg();
      const vol = Math.min(0.32, Math.max(0.045, intensity * 0.26));
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      const freq = c.dominoBase + Math.random() * c.dominoRand;
      osc.type = c.dominoOsc;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.54), now + c.dominoDecay * 0.85);

      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + c.dominoDecay);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + c.dominoDecay + 0.006);
    }

    /** Spring pad launch */
    playSpringLaunch() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const c = this.cfg();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = c.springOsc;
      osc.frequency.setValueAtTime(c.springStart, now);
      osc.frequency.exponentialRampToValueAtTime(c.springPeak, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(c.springEnd, now + 0.25);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(c.springFilter, now);

      gain.gain.setValueAtTime(this.profile === 'soft' ? 0.18 : 0.23, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.29);
    }

    /** Tactile electrical switch click */
    playSwitchClick(turnedOn = true) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const c = this.cfg();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = c.switchOsc;
      osc.frequency.setValueAtTime((turnedOn ? 500 : 370) * c.switchMult, now);
      osc.frequency.setValueAtTime((turnedOn ? 840 : 250) * c.switchMult, now + 0.028);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this.profile === 'heavy' ? 900 : 2400, now);

      gain.gain.setValueAtTime(this.profile === 'soft' ? 0.11 : 0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    }

    /** Wire or rope connection snap */
    playWireSnap() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const c = this.cfg();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(c.wireStart, now);
      osc.frequency.exponentialRampToValueAtTime(c.wireEnd, now + 0.075);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }

    /** Ion thruster / gravity field hum */
    playGravityWhoosh() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const c = this.cfg();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(c.whooshStart, now);
      osc.frequency.exponentialRampToValueAtTime(c.whooshEnd, now + 0.16);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    /** Goal flag checkpoint fanfare */
    playFlagCleared() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const c = this.cfg();
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const times = [0, 0.075, 0.15, 0.24];

      notes.forEach((freq, idx) => {
        const t = now + times[idx];
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();

        osc.type = idx === notes.length - 1 ? c.flagPeakOsc : c.flagOsc;
        osc.frequency.setValueAtTime(freq * c.flagOctave, t);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(this.profile === 'heavy' ? 1200 : 4200, t);

        const dur = idx === notes.length - 1 ? 0.62 : 0.19;
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(this.profile === 'soft' ? 0.16 : 0.2, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      });
    }

    /** Subtle UI interaction tick */
    playUiTick(pitch = 540) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const c = this.cfg();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = c.tickOsc;
      const p = pitch * c.tickMult;
      osc.frequency.setValueAtTime(p, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(60, p * 0.78), now + 0.025);
      gain.gain.setValueAtTime(this.profile === 'soft' ? 0.055 : 0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.035);
    }
  }

  global.SoundEngine = new SoundEngine();
})(window);

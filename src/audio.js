import { MODES } from './modes.js';

const midiToHz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createReverbImpulse(ctx, seconds = 4.2, decay = 2.7) {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    let smoothed = 0;
    for (let i = 0; i < length; i += 1) {
      const progress = i / length;
      const white = Math.random() * 2 - 1;
      smoothed = smoothed * 0.42 + white * 0.58;
      const attack = 1 - Math.exp(-progress * 190);
      const envelope = Math.pow(1 - progress, decay);
      data[i] = smoothed * envelope * attack;
    }
  }
  return impulse;
}

const PAN_PATTERN = [-0.34, 0.26, -0.16, 0.38, -0.28, 0.14, 0.32, -0.22, 0.2, -0.36];

class Channel {
  constructor(engine, modeKey) {
    this.engine = engine;
    this.ctx = engine.ctx;
    this.mode = MODES[modeKey];
    this.config = this.mode.audio;
    this.now = () => this.ctx.currentTime;
    this.chordDuration = (this.config.beatsPerChord * 60) / this.config.bpm;
    this.nextChordTime = this.ctx.currentTime + 0.08;
    this.chordIndex = 0;
    this.stopped = false;
    this.rand = mulberry32(hashString(`${modeKey}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`));
    this.timer = null;
    this.extraNodes = [];

    // Channel bus fades in for smooth starts and mode crossfades.
    this.bus = this.ctx.createGain();
    this.bus.gain.value = 0.0001;
    this.bus.connect(this.engine.musicInput);
    const now = this.ctx.currentTime;
    this.bus.gain.exponentialRampToValueAtTime(1, now + 0.9);

    this._buildFx();
    this._buildAir();
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), 320);
  }

  _buildFx() {
    const ctx = this.ctx;
    const cfg = this.config;

    this.dry = ctx.createGain();
    this.dry.gain.value = 1;
    this.dry.connect(this.bus);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.engine.impulse;
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.9;
    this.reverb.connect(this.reverbReturn).connect(this.bus);

    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 1;
    this.reverbIn.connect(this.reverb);

    this.delay = ctx.createDelay(1.6);
    this.delay.delayTime.value = Math.min(1.2, (60 / cfg.bpm) * 0.75);
    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.3;
    this.delayTone = ctx.createBiquadFilter();
    this.delayTone.type = 'lowpass';
    this.delayTone.frequency.value = 1900;
    this.delayReturn = ctx.createGain();
    this.delayReturn.gain.value = 0.42;
    this.delayIn = ctx.createGain();
    this.delayIn.gain.value = 1;
    this.delayIn.connect(this.delay);
    this.delay.connect(this.delayTone);
    this.delayTone.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delay);
    this.delay.connect(this.delayReturn);
    this.delayReturn.connect(this.bus);
  }

  _buildAir() {
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * 3);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = buffer.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        last = last * 0.985 + (Math.random() * 2 - 1) * 0.015;
        data[i] = last * 3.2;
      }
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = this.mode.id === 'velvet' ? 520 : 1150;
    filter.Q.value = 0.65;
    const gain = ctx.createGain();
    gain.gain.value = this.mode.id === 'velvet' ? 0.022 : 0.017;
    source.connect(filter).connect(gain).connect(this.dry);
    const airSend = ctx.createGain();
    airSend.gain.value = 0.35;
    gain.connect(airSend).connect(this.reverbIn);
    source.start();
    this.extraNodes.push(source);
  }

  schedule() {
    if (this.stopped) return;
    const now = this.ctx.currentTime;
    if (this.nextChordTime < now - this.chordDuration) {
      this.nextChordTime = now + 0.08;
      this.chordIndex = 0;
    }
    while (this.nextChordTime < now + 1.4) {
      this._playChord(this.chordIndex, this.nextChordTime);
      this.nextChordTime += this.chordDuration;
      this.chordIndex = (this.chordIndex + 1) % this.config.chords.length;
    }
  }

  _playChord(chordIndex, start) {
    const ctx = this.ctx;
    const cfg = this.config;
    const notes = cfg.chords[chordIndex];
    const duration = this.chordDuration;
    const attack = Math.min(2.1, duration * 0.34);
    const release = Math.min(2.5, duration * 0.38);
    const end = start + duration;
    const stopAt = end + release + 0.35;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.55;
    filter.frequency.setValueAtTime(cfg.padCutoff * 0.58, start);
    filter.frequency.linearRampToValueAtTime(cfg.padCutoff, start + attack * 1.1);
    filter.frequency.setValueAtTime(cfg.padCutoff, end - release);
    filter.frequency.linearRampToValueAtTime(cfg.padCutoff * 0.7, end + release);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(cfg.padGain, start + attack);
    env.gain.setValueAtTime(cfg.padGain, Math.max(start + attack, end - release));
    env.gain.linearRampToValueAtTime(0.0001, end + release * 0.92);

    filter.connect(env);
    env.connect(this.dry);
    const wet = ctx.createGain();
    wet.gain.value = cfg.reverbSend;
    env.connect(wet).connect(this.reverbIn);

    const perVoice = 0.42 / Math.sqrt(notes.length);
    const cleanup = [];

    notes.forEach((midi, index) => {
      const frequency = midiToHz(midi);
      const panner = ctx.createStereoPanner();
      panner.pan.value = PAN_PATTERN[index % PAN_PATTERN.length];
      panner.connect(filter);
      cleanup.push(panner, filter, env, wet);

      const spawn = (type, freq, detune, gainValue) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const gain = ctx.createGain();
        gain.gain.value = gainValue;
        osc.connect(gain).connect(panner);
        osc.start(start);
        osc.stop(stopAt);
        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {
            /* node already released */
          }
        };
      };

      spawn(cfg.padWave, frequency, -6, perVoice);
      spawn(cfg.padWave, frequency, 7, perVoice * 0.85);
      spawn('sine', frequency, 0, perVoice * 0.55);
    });

    // Low, steady root underneath each chord for warmth.
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.value = midiToHz(Math.max(28, notes[0] - 12));
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, start);
    subGain.gain.linearRampToValueAtTime(cfg.subGain, start + Math.min(1.2, attack));
    subGain.gain.setValueAtTime(cfg.subGain, Math.max(start + attack, end - release));
    subGain.gain.linearRampToValueAtTime(0.0001, end + release);
    subOsc.connect(subGain).connect(this.dry);
    subOsc.start(start);
    subOsc.stop(stopAt);
    subOsc.onended = () => {
      try {
        subOsc.disconnect();
        subGain.disconnect();
      } catch {
        /* node already released */
      }
    };

    this._schedulePlucks(notes, chordIndex, start, duration);

    // The env node is referenced by oscillators through the filter; release later.
    window.setTimeout(() => {
      cleanup.forEach((node) => {
        try {
          node.disconnect();
        } catch {
          /* node already released */
        }
      });
    }, (stopAt - ctx.currentTime + 0.6) * 1000);
  }

  _schedulePlucks(notes, chordIndex, start, duration) {
    const cfg = this.config;
    const pluck = cfg.pluck;
    const beat = 60 / cfg.bpm;
    const totalBeats = cfg.beatsPerChord;
    const poolHigh = notes.map((n) => n + pluck.register);
    const scale = cfg.scale && cfg.scale.length ? cfg.scale : poolHigh;

    if (pluck.style === 'arp') {
      const pattern = [0, 2, 4, 5, 3, 1, 2, 4, 5, 4, 2, 0, 1, 3, 5, 2];
      const steps = totalBeats * 2;
      for (let step = 0; step < steps; step += 1) {
        if (step === 7 || step === 15) continue; // breathing space
        const pool = [...poolHigh, ...poolHigh.map((n) => n + 12)];
        const noteIndex = pattern[step % pattern.length] % pool.length;
        const time = start + step * (beat * 0.5) + (this.rand() - 0.5) * 0.012;
        const accent = step % 4 === 0 ? 1.0 : 0.72;
        const pan = step % 2 === 0 ? -0.28 : 0.28;
        this._pluck(pool[noteIndex], time, accent, pan);
      }
      return;
    }

    if (pluck.style === 'pulse') {
      const offsets = [0, 1.5, 2.5, 4, 5, 6.5];
      offsets.forEach((offset, i) => {
        if (this.rand() > 0.72) return;
        if (offset >= totalBeats) return;
        const note = poolHigh[(i + chordIndex) % poolHigh.length] + (i % 3 === 2 ? 12 : 0);
        const pan = i % 2 === 0 ? -0.24 : 0.24;
        this._pluck(note, start + offset * beat, 0.74 + this.rand() * 0.26, pan);
      });
      return;
    }

    // Lucid: sparse, glassy droplets scattered across the chord.
    const offsets = [0.5, 2, 3.5, 5, 6.5];
    offsets.forEach((offset, i) => {
      if (this.rand() > 0.76) return;
      const note = scale[(chordIndex * 3 + i * 2 + Math.floor(this.rand() * 2)) % scale.length];
      const pan = this.rand() * 0.8 - 0.4;
      this._pluck(note, start + offset * beat + (this.rand() - 0.5) * 0.03, 0.62 + this.rand() * 0.3, pan);
    });
  }

  _pluck(midi, start, velocity, pan) {
    const ctx = this.ctx;
    const cfg = this.config.pluck;
    const frequency = midiToHz(midi);
    const peak = cfg.gain * velocity;
    const stopAt = start + cfg.decay + 0.15;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(peak, start + 0.014);
    env.gain.exponentialRampToValueAtTime(peak * 0.32, start + cfg.decay * 0.3);
    env.gain.exponentialRampToValueAtTime(0.0001, start + cfg.decay);

    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    env.connect(panner);
    panner.connect(this.dry);
    const wet = ctx.createGain();
    wet.gain.value = 0.78;
    panner.connect(wet).connect(this.reverbIn);
    const echo = ctx.createGain();
    echo.gain.value = this.config.delaySend + 0.14;
    panner.connect(echo).connect(this.delayIn);

    const osc = ctx.createOscillator();
    osc.type = cfg.wave;
    osc.frequency.value = frequency;
    const oscGain = ctx.createGain();
    oscGain.gain.value = 1;
    osc.connect(oscGain).connect(env);
    osc.start(start);
    osc.stop(stopAt);

    let shimmer = null;
    let shimmerGainNode = null;
    if (cfg.shimmer > 0.01) {
      shimmer = ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.value = frequency * 2;
      shimmerGainNode = ctx.createGain();
      shimmerGainNode.gain.value = cfg.shimmer * 0.42;
      shimmer.connect(shimmerGainNode).connect(env);
      shimmer.start(start);
      shimmer.stop(stopAt);
    }

    osc.onended = () => {
      try {
        osc.disconnect();
        oscGain.disconnect();
        env.disconnect();
        panner.disconnect();
        wet.disconnect();
        echo.disconnect();
        if (shimmer) shimmer.disconnect();
        if (shimmerGainNode) shimmerGainNode.disconnect();
      } catch {
        /* node already released */
      }
    };
  }

  stop(fade = 0.5) {
    if (this.stopped) return;
    this.stopped = true;
    window.clearInterval(this.timer);
    const now = this.ctx.currentTime;
    const current = Math.max(0.0001, this.bus.gain.value);
    try {
      this.bus.gain.cancelScheduledValues(now);
      this.bus.gain.setValueAtTime(current, now);
      this.bus.gain.exponentialRampToValueAtTime(0.0001, now + fade);
    } catch {
      /* context may be closing */
    }
    window.setTimeout(() => {
      this.extraNodes.forEach((node) => {
        try {
          node.stop();
          node.disconnect();
        } catch {
          /* node already released */
        }
      });
      [this.bus, this.dry, this.reverb, this.reverbReturn, this.reverbIn, this.delay, this.delayFeedback, this.delayTone, this.delayReturn, this.delayIn].forEach((node) => {
        try {
          node.disconnect();
        } catch {
          /* node already released */
        }
      });
    }, (fade + 3.2) * 1000);
  }
}

export class SoundScape {
  constructor({ mode = 'lucid', volume = 0.72 } = {}) {
    this.mode = mode;
    this.volume = clamp(volume, 0, 1);
    this.playing = false;
    this.ctx = null;
    this.channel = null;
    this.impulse = null;
    this.freqData = null;
    this.timeData = null;
    this.waveBuffer = new Uint8Array(128);
    this.levels = { bass: 0, mid: 0, treble: 0, energy: 0 };
    this._suspendTimer = null;
    this._startToken = 0;
  }

  _init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error('Web Audio is not supported in this browser.');
    this.ctx = new AudioCtx({ latencyHint: 'interactive' });

    this.musicInput = this.ctx.createGain();
    this.musicInput.gain.value = 1;

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.28;

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0001;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.82;
    this.analyser.minDecibels = -88;
    this.analyser.maxDecibels = -18;

    this.musicInput.connect(this.compressor).connect(this.master).connect(this.analyser).connect(this.ctx.destination);
    this.impulse = createReverbImpulse(this.ctx);
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeData = new Uint8Array(this.analyser.fftSize);
  }

  _targetGain() {
    return Math.max(0.0001, Math.pow(this.volume, 1.25) * 0.92);
  }

  _replaceChannel(fade = 0.55) {
    if (this.channel) {
      const previous = this.channel;
      previous.stop(fade);
    }
    this.channel = new Channel(this, this.mode);
  }

  async play() {
    this._init();
    window.clearTimeout(this._suspendTimer);
    try {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
    } catch {
      throw new Error('Audio could not start. Please tap again.');
    }
    this.playing = true;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.exponentialRampToValueAtTime(this._targetGain(), now + 0.55);
    this._replaceChannel(0.45);
  }

  pause() {
    if (!this.ctx || !this.playing) return;
    this.playing = false;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), now);
    this.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    if (this.channel) {
      this.channel.stop(0.35);
      this.channel = null;
    }
    this._suspendTimer = window.setTimeout(() => {
      if (!this.playing && this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }, 430);
  }

  async toggle() {
    if (this.playing) {
      this.pause();
      return false;
    }
    await this.play();
    return true;
  }

  setMode(mode) {
    if (!MODES[mode] || this.mode === mode) return;
    this.mode = mode;
    if (this.playing && this.ctx) {
      this._replaceChannel(0.65);
    }
  }

  setVolume(value) {
    this.volume = clamp(Number(value) || 0, 0, 1);
    if (this.ctx && this.playing) {
      const now = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this._targetGain(), now, 0.05);
    }
  }

  getWaveform() {
    const out = this.waveBuffer;
    if (!this.ctx || !this.playing || this.ctx.state !== 'running') {
      out.fill(128);
      return out;
    }
    this.analyser.getByteTimeDomainData(this.timeData);
    const step = Math.floor(this.timeData.length / out.length);
    for (let i = 0; i < out.length; i += 1) {
      out[i] = this.timeData[i * step];
    }
    return out;
  }

  getLevels() {
    const result = this.levels;
    if (!this.ctx || !this.playing || this.ctx.state !== 'running') {
      result.bass = 0;
      result.mid = 0;
      result.treble = 0;
      result.energy = 0;
      return result;
    }
    const freq = this.freqData;
    const time = this.timeData;
    this.analyser.getByteFrequencyData(freq);
    this.analyser.getByteTimeDomainData(time);

    const avg = (start, end, boost = 1) => {
      let sum = 0;
      const max = Math.min(end, freq.length);
      for (let i = start; i < max; i += 1) sum += freq[i];
      return clamp((sum / ((max - start) * 255)) * boost, 0, 1);
    };
    const bass = avg(1, 7, 1.12);
    const mid = avg(8, 32, 1.55);
    const treble = avg(34, 130, 2.5);
    let rms = 0;
    for (let i = 0; i < time.length; i += 4) {
      const v = (time[i] - 128) / 128;
      rms += v * v;
    }
    rms = Math.sqrt(rms / (time.length / 4));
    result.bass = bass;
    result.mid = mid;
    result.treble = treble;
    result.energy = clamp(rms * 2.6 + bass * 0.22 + mid * 0.14, 0, 1);
    return result;
  }
}

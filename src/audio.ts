// Every sound is synthesised with the Web Audio API: pump hum, trickling water, fan, bubbles and the
// contraption's clatter. Nothing is downloaded. Off until the player switches it on.
import type { ContraptionSound } from './render/contraption.ts';

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private pumpGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private nextBubble = 0;
  enabled = false;

  /** Must be called from a user gesture the first time. */
  toggle(): boolean {
    if (!this.ctx) this.start();
    this.enabled = !this.enabled;
    const ctx = this.ctx;
    if (ctx && this.master) {
      if (this.enabled) void ctx.resume();
      this.master.gain.setTargetAtTime(this.enabled ? 0.9 : 0, ctx.currentTime, 0.08);
    }
    return this.enabled;
  }

  private start(): void {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;

    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;

    // Pump: mains hum and its harmonic through a low-pass, like a small submersible pump.
    const pumpGain = ctx.createGain();
    pumpGain.gain.value = 0.05;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    for (const [f, type, g] of [[50, 'sine', 0.6], [100, 'sawtooth', 0.25], [150, 'triangle', 0.12]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(lp);
      o.start();
    }
    lp.connect(pumpGain).connect(master);
    this.pumpGain = pumpGain;

    // Trickling water: band-passed noise with a slow wobble.
    const water = this.loopNoise();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.8;
    const waterGain = ctx.createGain();
    waterGain.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.35;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 400;
    lfo.connect(lfoGain).connect(bp.frequency);
    lfo.start();
    water.connect(bp).connect(waterGain).connect(master);
    this.waterGain = waterGain;

    // Circulation fan: soft low noise.
    const fan = this.loopNoise();
    const fanLp = ctx.createBiquadFilter();
    fanLp.type = 'lowpass';
    fanLp.frequency.value = 380;
    const fanGain = ctx.createGain();
    fanGain.gain.value = 0.05;
    fan.connect(fanLp).connect(fanGain).connect(master);
  }

  private loopNoise(): AudioBufferSourceNode {
    const ctx = this.ctx;
    if (!ctx || !this.noise) throw new Error('audio not started');
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    src.start(0, Math.random());
    return src;
  }

  /** Called every frame. */
  update(pump: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    const now = ctx.currentTime;
    this.pumpGain?.gain.setTargetAtTime(pump ? 0.05 : 0, now, 0.2);
    this.waterGain?.gain.setTargetAtTime(pump ? 0.05 : 0.0, now, 0.4);
    if (pump && now > this.nextBubble) {
      this.nextBubble = now + 0.15 + Math.random() * 0.6;
      this.blip(420 + Math.random() * 600, 0.012, 0.07, 1.8);
    }
  }

  private blip(freq: number, gain: number, dur: number, glide: number, type: OscillatorType = 'sine'): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.enabled) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, now);
    o.frequency.exponentialRampToValueAtTime(freq * glide, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g).connect(this.master);
    o.start(now);
    o.stop(now + dur + 0.02);
  }

  private burst(freq: number, q: number, gain: number, dur: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || !this.enabled) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.05);
    g.gain.setValueAtTime(gain, now + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(now, Math.random());
    src.stop(now + dur + 0.05);
  }

  contraption(s: ContraptionSound): void {
    switch (s) {
      case 'crane': this.blip(140, 0.03, 0.6, 1.2, 'square'); break;
      case 'roll': this.burst(500, 2, 0.08, 0.8); break;
      case 'clack': this.blip(1800, 0.12, 0.05, 0.5, 'triangle'); this.blip(900, 0.08, 0.08, 0.6, 'triangle'); break;
      case 'pour': this.burst(2200, 0.7, 0.1, 1.2); break;
      case 'squeak':
        this.blip(900, 0.08, 0.18, 1.6);
        setTimeout(() => this.blip(1000, 0.07, 0.15, 1.5), 200);
        break;
    }
  }

  chime(): void {
    this.blip(660, 0.08, 0.5, 1);
    setTimeout(() => this.blip(990, 0.07, 0.7, 1), 140);
  }

  pluck(): void {
    this.blip(330, 0.1, 0.25, 0.7, 'triangle');
  }

  alert(): void {
    this.blip(220, 0.06, 0.35, 0.8, 'sawtooth');
  }
}

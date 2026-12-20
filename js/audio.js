// Sons e música sintetizados com Web Audio: não usa arquivos externos.
import { settings } from './settings.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = [[48, 55, 59, 64], [45, 52, 55, 60], [50, 57, 60, 65], [43, 50, 53, 59]]; // Cmaj7 Am7 Dm7 G7
const SCALE = [72, 74, 76, 79, 81, 84];

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.last = {};
    this.musicOn = false;
    this.beat = 0;
    this.nextTime = 0;
  }

  // Precisa ser chamado depois de um clique ou tecla do jogador.
  unlock() {
    if (!this.ctx) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Context) return;
      this.ctx = new Context();
      this.master = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.master.connect(this.ctx.destination);
      const length = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.master;
    this.musicBus.gain.value = settings.music * .5;
    this.sfxBus.gain.value = settings.sfx;
  }

  tone(freq, dur, { type = 'sine', vol = .2, slide = 0, delay = 0, bus = this.sfxBus } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + .012);
    gain.gain.exponentialRampToValueAtTime(.0001, t + dur);
    osc.connect(gain).connect(bus);
    osc.start(t);
    osc.stop(t + dur + .05);
  }

  noise(dur, { freq = 1500, q = .8, vol = .2, type = 'bandpass', delay = 0, bus = this.sfxBus } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + .01);
    gain.gain.exponentialRampToValueAtTime(.0001, t + dur);
    source.connect(filter).connect(gain).connect(bus);
    source.start(t, Math.random() * .5);
    source.stop(t + dur + .05);
  }

  // Toca um efeito; "gap" evita repetir rápido demais (ex.: espalhar molho).
  play(name, gap = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (gap && now - (this.last[name] || -9) < gap) return;
    this.last[name] = now;
    const sounds = {
      click: () => { this.tone(660, .07, { type: 'triangle', vol: .12 }); },
      pickup: () => { this.tone(380, .09, { type: 'triangle', vol: .14, slide: 220 }); },
      drop: () => { this.tone(300, .1, { type: 'triangle', vol: .14, slide: -150 }); this.noise(.06, { freq: 500, vol: .12 }); },
      roll: () => { this.noise(.18, { freq: 260, q: .5, vol: .13 }); },
      sauce: () => { this.noise(.16, { freq: 700, q: 1.2, vol: .12 }); this.tone(170, .1, { vol: .06, slide: -60 }); },
      cheese: () => { this.noise(.2, { freq: 4200, q: .7, vol: .1, type: 'highpass' }); },
      topping: () => { this.tone(520, .05, { type: 'triangle', vol: .09, slide: -200 }); },
      cut: () => { this.noise(.14, { freq: 2600, q: 1.5, vol: .18 }); this.tone(900, .1, { type: 'square', vol: .04, slide: -500 }); },
      oven: () => { this.noise(.45, { freq: 220, q: .5, vol: .22, type: 'lowpass' }); this.tone(110, .3, { type: 'sawtooth', vol: .05, slide: -40 }); },
      trash: () => { this.noise(.3, { freq: 900, q: .6, vol: .2 }); this.tone(140, .25, { type: 'square', vol: .08, slide: -80 }); },
      cash: () => { this.tone(1200, .12, { type: 'triangle', vol: .13 }); this.tone(1600, .3, { type: 'triangle', vol: .13, delay: .1 }); this.noise(.08, { freq: 6000, vol: .06, type: 'highpass', delay: .04 }); },
      bell: () => { this.tone(1046, .5, { vol: .14 }); this.tone(1568, .6, { vol: .08, delay: .02 }); },
      chime: () => { [784, 988, 1175].forEach((f, i) => this.tone(f, .45, { vol: .12, delay: i * .1 })); },
      alert: () => { this.tone(520, .13, { type: 'square', vol: .06 }); this.tone(390, .22, { type: 'square', vol: .06, delay: .15 }); },
      error: () => { this.tone(180, .22, { type: 'sawtooth', vol: .08, slide: -50 }); },
      ready: () => { [660, 880].forEach((f, i) => this.tone(f, .2, { type: 'triangle', vol: .12, delay: i * .12 })); },
      step: () => { this.noise(.05, { freq: 320, q: .7, vol: .07, type: 'lowpass' }); },
      door: () => { this.tone(880, .3, { vol: .08 }); this.tone(660, .4, { vol: .08, delay: .18 }); },
    };
    sounds[name]?.();
  }

  // Música: acordes macios, baixo e notas ocasionais, num ritmo calmo.
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    this.nextTime = this.ctx.currentTime + .1;
    this.timer = setInterval(() => this.scheduleMusic(), 120);
  }

  stopMusic() { this.musicOn = false; clearInterval(this.timer); }

  scheduleMusic() {
    if (!this.ctx || this.ctx.state !== 'running') { if (this.ctx) this.nextTime = this.ctx.currentTime + .1; return; }
    const beatLength = 60 / 84;
    while (this.nextTime < this.ctx.currentTime + .4) {
      const step = this.beat % 16;
      const chord = CHORDS[Math.floor(this.beat / 4) % 4];
      const delay = this.nextTime - this.ctx.currentTime;
      if (step % 4 === 0) {
        chord.slice(1).forEach((note) => this.tone(NOTE(note), beatLength * 3.6, { type: 'triangle', vol: .05, delay, bus: this.musicBus }));
        this.tone(NOTE(chord[0] - 12), beatLength * 1.4, { vol: .16, delay, bus: this.musicBus });
      } else if (step % 4 === 2) {
        this.tone(NOTE(chord[0] - 12 + 7), beatLength * .8, { vol: .09, delay, bus: this.musicBus });
      }
      if (Math.random() < .28) {
        const note = SCALE[Math.floor(Math.random() * SCALE.length)];
        this.tone(NOTE(note), beatLength * 1.6, { vol: .07, delay: delay + (Math.random() < .5 ? 0 : beatLength / 2), bus: this.musicBus });
      }
      this.noise(.04, { freq: 7000, vol: .025, type: 'highpass', delay, bus: this.musicBus });
      this.beat += 1;
      this.nextTime += beatLength;
    }
  }
}

export const gameAudio = new GameAudio();

/* 音效全部用 WebAudio 合成，不依赖音频文件；减少动态效果时仍可静音 */

type ToneOpts = {
  type?: OscillatorType;
  gain?: number;
  slideTo?: number;
  delay?: number;
  attack?: number;
};

type NoiseOpts = {
  gain?: number;
  freq?: number;
  q?: number;
  type?: BiquadFilterType;
  slideTo?: number;
  delay?: number;
};

const AC = typeof window !== 'undefined' ? (window.AudioContext || (window as any).webkitAudioContext) : null;

export const Sound = {
  ctx: null as AudioContext | null,
  /** 总线：统一增益 + 压缩，避免提高响度后削波 */
  bus: null as GainNode | null,
  /** 默认静音，桌面页挂载时按 S.soundOn 同步 */
  enabled: false,

  init(): AudioContext | null {
    if (!this.enabled || !AC) return null;
    if (!this.ctx) this.ctx = new AC();
    if (!this.bus) {
      const bus = this.ctx.createGain();
      bus.gain.value = 0.85;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 24;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.25;
      bus.connect(comp).connect(this.ctx.destination);
      this.bus = bus;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  },

  tone(freq: number, dur: number, opts: ToneOpts = {}) {
    const { type = 'sine', gain = 0.06, slideTo, delay = 0, attack = 0.006 } = opts;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.bus ?? ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  },

  noise(dur: number, opts: NoiseOpts = {}) {
    const { gain = 0.06, freq = 1200, q = 1, type = 'bandpass', slideTo, delay = 0 } = opts;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.value = q;
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(this.bus ?? ctx.destination);
    src.start(t);
    src.stop(t + dur);
  },

  shuffle() {
    if (!this.init()) return;
    for (let i = 0; i < 8; i += 1) {
      this.noise(0.08, { gain: 0.06, freq: 1600 + Math.random() * 1600, q: 0.8, delay: i * 0.075 });
    }
    this.tone(90, 0.2, { type: 'sine', gain: 0.045 });
  },
  /** 底牌悬念：灯光收紧时的上升紧张音 */
  tension(duration = 900) {
    if (!this.init()) return;
    const steps = 6;
    for (let i = 0; i < steps; i += 1) {
      this.tone(220 + i * 36, 0.12, {
        type: 'sine',
        gain: 0.02 + i * 0.004,
        delay: (duration / 1000) * (i / steps),
      });
    }
  },
  deal() {
    if (!this.init()) return;
    this.noise(0.09, { gain: 0.065, freq: 2600, q: 1.6 });
    this.tone(150, 0.09, { type: 'triangle', gain: 0.03, slideTo: 90 });
  },
  land() {
    if (!this.init()) return;
    this.noise(0.05, { gain: 0.05, freq: 900, q: 2 });
    this.tone(220, 0.06, { type: 'triangle', gain: 0.026 });
  },
  flip() {
    if (!this.init()) return;
    this.noise(0.2, { gain: 0.06, freq: 600, q: 0.7, slideTo: 2400 });
    this.tone(120, 0.16, { gain: 0.035, slideTo: 70 });
  },
  reveal() {
    if (!this.init()) return;
    [880, 1320, 1760].forEach((f, i) => {
      this.tone(f, 0.5 - i * 0.08, { type: 'sine', gain: 0.055 / (i + 1), delay: i * 0.04 });
    });
    this.tone(440, 0.6, { type: 'triangle', gain: 0.035 });
  },
  open() {
    if (!this.init()) return;
    this.noise(0.16, { gain: 0.05, freq: 1500, q: 0.9, slideTo: 3200 });
  },
  mask() {
    if (!this.init()) return;
    this.noise(0.12, { gain: 0.05, freq: 700, q: 0.8, slideTo: 200 });
  },
  rub() {
    if (!this.init()) return;
    this.noise(0.07, { gain: 0.02, freq: 900 + Math.random() * 600, q: 0.9 });
  },
  drink() {
    if (!this.init()) return;
    this.tone(180, 0.16, { type: 'sine', gain: 0.07, slideTo: 80 });
    this.noise(0.06, { gain: 0.05, freq: 1200 });
    this.tone(2400, 0.18, { type: 'triangle', gain: 0.016, delay: 0.02 });
  },
  lock() {
    if (!this.init()) return;
    this.noise(0.12, { gain: 0.08, freq: 300, q: 1 });
    this.tone(70, 0.5, { type: 'sine', gain: 0.06, slideTo: 55 });
  },
  /** 轮到你：两音上行，手机放桌上也能听见 */
  turn() {
    if (!this.init()) return;
    this.tone(659, 0.14, { type: 'triangle', gain: 0.2 });
    this.tone(880, 0.22, { type: 'triangle', gain: 0.18, delay: 0.13 });
  },
  /** 过牌：一声轻敲，别盖住说话 */
  pass() {
    if (!this.init()) return;
    this.noise(0.05, { gain: 0.13, freq: 720, q: 1.4 });
    this.tone(320, 0.09, { type: 'triangle', gain: 0.12, slideTo: 240 });
  },
  tick(i = 0) {
    if (!this.init()) return;
    this.tone(220 * Math.pow(1.1, i), 0.18, { type: 'triangle', gain: 0.036 });
  },
  gong() {
    if (!this.init()) return;
    this.tone(65, 1.6, { type: 'sine', gain: 0.14 });
    this.tone(98, 1.4, { type: 'sine', gain: 0.04 });
    // 补 130 / 260 Hz 谐波，手机小喇叭才放得出低频锣声
    this.tone(130, 1.2, { type: 'triangle', gain: 0.06 });
    this.tone(260, 0.9, { type: 'sine', gain: 0.03 });
    this.noise(0.5, { gain: 0.05, freq: 220, q: 0.5 });
  },
  /** 稀有牌型亮牌：上行的三音号角 */
  crown() {
    if (!this.init()) return;
    [523, 659, 784, 1047].forEach((f, i) => {
      this.tone(f, 0.3 - i * 0.03, { type: 'triangle', gain: 0.16, delay: i * 0.08 });
    });
    this.noise(0.25, { gain: 0.05, freq: 3200, q: 0.7, delay: 0.24 });
  },
};

/**
 * 只有带震动马达的触屏设备才会真震（iOS Safari 没有 Vibration API）。
 * 返回是否真的震了，调用方据此降级成视觉提示。
 */
export function haptic(pattern: number | number[] = 10): boolean {
  try {
    if (!navigator.vibrate || !window.matchMedia('(pointer: coarse)').matches) return false;
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

export const REDUCE =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

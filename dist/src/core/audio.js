/**
 * 音频引擎：音效为合成音，心经优先播放 assets/audio/ 下的真实录音
 *
 * 知识库《音频与混音规范》要求：音效短促、背景音可闪避、总量不削波。
 * 正式音源到位后，替换点集中在 SFX_SPEC 与 startBgm，其余调用不变。
 */
/** 音色配方：每类由 2–4 个声部叠成，避免单振荡器的“测试音”感 */
export const SFX_SPEC = {
    key: {
        total: 0.04,
        voices: [{ type: 'square', freq: 1200, dur: 0.03, gain: 0.16, attack: 0.002, filter: 4000 }],
    },
    woodfish: {
        total: 0.12,
        gap: 80,
        voices: [
            { type: 'noise', freq: 0, dur: 0.008, gain: 0.5, filter: 3000 },
            { type: 'triangle', freq: 700, dur: 0.09, gain: 0.2, attack: 0.002 },
        ],
    },
    bell: {
        total: 1.6,
        wet: 0.45,
        voices: [
            { type: 'sine', freq: 330, dur: 1.6, gain: 0.22, attack: 0.005 },
            { type: 'sine', freq: 911, dur: 1.1, gain: 0.08, attack: 0.005 },
            { type: 'sine', freq: 1782, dur: 0.7, gain: 0.04, attack: 0.004 },
        ],
    },
    drum: {
        total: 0.9,
        wet: 0.3,
        voices: [
            { type: 'sine', freq: 95, freqEnd: 55, dur: 0.9, gain: 0.34, attack: 0.004 },
            { type: 'noise', freq: 0, dur: 0.04, gain: 0.24, filter: 1200 },
        ],
    },
    draw: {
        total: 0.15,
        voices: [
            { type: 'noise', freq: 0, dur: 0.13, gain: 0.28, filter: 5200 },
            { type: 'triangle', freq: 880, freqEnd: 1320, dur: 0.12, gain: 0.1, attack: 0.004 },
        ],
    },
    light: {
        total: 0.2,
        voices: [
            { type: 'noise', freq: 0, dur: 0.05, gain: 0.18, filter: 1400 },
            { type: 'sine', freq: 330, dur: 0.2, gain: 0.16, attack: 0.03 },
            { type: 'sine', freq: 495, dur: 0.18, gain: 0.08, attack: 0.04 },
        ],
    },
    unlock: {
        total: 0.2,
        wet: 0.3,
        voices: [
            { type: 'sine', freq: 1174, dur: 0.2, gain: 0.12, attack: 0.004 },
            { type: 'sine', freq: 1760, dur: 0.16, gain: 0.06, attack: 0.004 },
        ],
    },
    remind_am: {
        total: 0.3,
        wet: 0.25,
        voices: [
            { type: 'sine', freq: 523, dur: 0.12, gain: 0.1, attack: 0.02 },
            { type: 'sine', freq: 659, dur: 0.12, gain: 0.1, attack: 0.02, delay: 0.11 },
            { type: 'sine', freq: 784, dur: 0.16, gain: 0.1, attack: 0.02, delay: 0.22 },
        ],
    },
    remind_pm: {
        total: 0.3,
        wet: 0.25,
        voices: [
            { type: 'sine', freq: 784, dur: 0.12, gain: 0.1, attack: 0.02 },
            { type: 'sine', freq: 659, dur: 0.12, gain: 0.1, attack: 0.02, delay: 0.11 },
            { type: 'sine', freq: 523, dur: 0.16, gain: 0.1, attack: 0.02, delay: 0.22 },
        ],
    },
    stamp: {
        total: 0.12,
        voices: [
            { type: 'sine', freq: 150, freqEnd: 90, dur: 0.11, gain: 0.28, attack: 0.003 },
            { type: 'noise', freq: 0, dur: 0.02, gain: 0.18, filter: 2000 },
        ],
    },
    done: {
        total: 0.35,
        wet: 0.3,
        voices: [
            { type: 'sine', freq: 660, dur: 0.16, gain: 0.14, attack: 0.01 },
            { type: 'sine', freq: 990, dur: 0.2, gain: 0.1, attack: 0.01, delay: 0.12 },
        ],
    },
    error: {
        total: 0.1,
        voices: [{ type: 'sawtooth', freq: 170, freqEnd: 120, dur: 0.09, gain: 0.14, attack: 0.002, filter: 900 }],
    },
};
export class AudioEngine {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.bg = null;
        this.bgNodes = [];
        this.noise = null;
        this.reverb = null;
        this.sutraEl = null;
        this.sutraNode = null;
        this.sutraFailed = false;
        this.sutraUrl = '';
        this.sutraDur = 0;
        this.lastSfx = 0;
        this.muted = false;
        this.volume = 3;
    }
    ensure() {
        if (typeof window === 'undefined')
            return null;
        if (!this.ctx) {
            const C = window.AudioContext || window.webkitAudioContext;
            if (!C)
                return null;
            const ctx = new C();
            this.ctx = ctx;
            this.master = ctx.createGain();
            this.master.gain.value = 0.6;
            // 限幅：防止多声部叠加时削波
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -12;
            comp.knee.value = 6;
            comp.ratio.value = 6;
            comp.attack.value = 0.003;
            comp.release.value = 0.12;
            this.master.connect(comp).connect(ctx.destination);
            this.bg = ctx.createGain();
            this.bg.gain.value = 0;
            this.bg.connect(this.master);
            this.noise = this.makeNoise(ctx);
            // 简易混响：噪声脉冲响应 + 指数衰减，给钟鼓一点空间感
            const len = Math.floor(ctx.sampleRate * 1.8);
            const ir = ctx.createBuffer(2, len, ctx.sampleRate);
            for (let ch = 0; ch < 2; ch++) {
                const d = ir.getChannelData(ch);
                for (let i = 0; i < len; i++)
                    d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
            }
            this.reverb = ctx.createConvolver();
            this.reverb.buffer = ir;
            this.reverb.connect(this.master);
            this.applyGain();
        }
        if (this.ctx.state === 'suspended')
            void this.ctx.resume();
        return this.ctx;
    }
    makeNoise(ctx) {
        const len = Math.floor(ctx.sampleRate * 0.15);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++)
            data[i] = Math.random() * 2 - 1;
        return buf;
    }
    applyGain() {
        if (!this.master)
            return;
        this.master.gain.value = this.muted ? 0 : 0.22 * this.volume;
    }
    setVolume(v) {
        this.volume = v;
        this.applyGain();
    }
    setMuted(m) {
        this.muted = m;
        this.applyGain();
    }
    /** 播放一条声部 */
    voice(ctx, v, t0, dest) {
        const g = ctx.createGain();
        const peak = v.gain;
        const attack = v.attack ?? 0.004;
        const start = t0 + (v.delay ?? 0);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(peak, start + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, start + v.dur);
        let node = g;
        if (v.filter) {
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = v.filter;
            g.connect(f);
            node = f;
        }
        node.connect(dest);
        if (v.type === 'noise') {
            const src = ctx.createBufferSource();
            src.buffer = this.noise;
            src.connect(g);
            src.start(start);
            src.stop(start + v.dur);
            return;
        }
        const osc = ctx.createOscillator();
        osc.type = v.type;
        osc.frequency.setValueAtTime(v.freq, start);
        if (v.freqEnd)
            osc.frequency.exponentialRampToValueAtTime(v.freqEnd, start + v.dur);
        osc.connect(g);
        osc.start(start);
        osc.stop(start + v.dur + 0.02);
    }
    sfx(kind, minGapMs = 0) {
        const spec = SFX_SPEC[kind];
        const gap = minGapMs || spec.gap || 0;
        const now = performance.now();
        if (gap && now - this.lastSfx < gap)
            return;
        this.lastSfx = now;
        const ctx = this.ensure();
        if (!ctx || !this.master)
            return;
        const t0 = ctx.currentTime + 0.001;
        const bus = ctx.createGain();
        bus.connect(this.master);
        if (spec.wet && this.reverb) {
            const send = ctx.createGain();
            send.gain.value = spec.wet;
            bus.connect(send).connect(this.reverb);
        }
        for (const v of spec.voices)
            this.voice(ctx, v, t0, bus);
    }
    /**
     * 播放心经音频文件。按优先级尝试：
     *   assets/audio/sutra.mp3 → sutra.m4a → sutra_placeholder.m4a
     * 全部缺失或解码失败时回退到合成背景音。
     * 返回 true 表示拿到了一份可播放的音频。
     */
    startSutra(urls = ['./assets/audio/sutra.mp3', './assets/audio/sutra.m4a', './assets/audio/sutra_placeholder.m4a'], loop = true, onEnded) {
        if (typeof Audio === 'undefined')
            return false;
        const ctx = this.ensure();
        if (!ctx || !this.master)
            return false;
        if (this.sutraFailed)
            return false;
        if (this.sutraEl) {
            void this.sutraEl.play().catch(() => { this.sutraFailed = true; this.startBgm(); });
            return true;
        }
        const tryAt = (i) => {
            if (i >= urls.length) {
                this.sutraFailed = true;
                this.startBgm();
                return;
            }
            const el = new Audio(urls[i]);
            el.loop = loop;
            if (!loop && onEnded)
                el.addEventListener('ended', onEnded, { once: true });
            el.preload = 'auto';
            el.addEventListener('error', () => {
                this.sutraEl = null;
                this.sutraNode = null;
                tryAt(i + 1);
            }, { once: true });
            try {
                this.sutraNode = ctx.createMediaElementSource(el);
                this.sutraNode.connect(this.master);
            }
            catch {
                this.sutraNode = null;
            }
            el.play().then(() => {
                this.sutraEl = el;
                this.sutraUrl = urls[i];
                this.sutraDur = Number.isFinite(el.duration) ? el.duration : 0;
            }).catch(() => {
                this.sutraEl = null;
                tryAt(i + 1);
            });
        };
        tryAt(0);
        return true;
    }
    pauseSutra() {
        this.sutraEl?.pause();
    }
    /** 是否已加载到真实音频（供界面显示） */
    get sutraReady() {
        return !!this.sutraEl && !this.sutraFailed;
    }
    /** 当前音频时长（秒）；0 表示没有真实音频 */
    get sutraDuration() {
        return this.sutraDur;
    }
    /** 是否用的是占位录音 */
    get sutraIsPlaceholder() {
        return this.sutraUrl.includes('placeholder');
    }
    /** 背景音：三个微失谐正弦 + 低通 + 慢速起伏，替代原先的裸正弦叠置 */
    startBgm() {
        const ctx = this.ensure();
        if (!ctx || !this.bg || this.bgNodes.length)
            return;
        const pad = ctx.createGain();
        pad.gain.value = 0.55;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        // 抬到中音区：D3/A3 在小喇叭上几乎听不见
        lp.frequency.value = 2200;
        pad.connect(lp).connect(this.bg);
        for (const [i, hz] of [293.66, 440, 587.33].entries()) {
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.type = 'sine';
            o.frequency.value = hz;
            o.detune.value = i % 2 ? 6 : -6;
            g.gain.value = 0.6 / (i + 1);
            o.connect(g).connect(pad);
            o.start();
            this.bgNodes.push(o, g);
        }
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.07;
        lfoGain.gain.value = 0.12;
        lfo.connect(lfoGain).connect(pad.gain);
        lfo.start();
        this.bgNodes.push(lfo, lfoGain, pad, lp);
        this.bg.gain.cancelScheduledValues(ctx.currentTime);
        this.bg.gain.setTargetAtTime(0.55, ctx.currentTime, 0.4);
    }
    stopBgm() {
        const ctx = this.ctx;
        if (!ctx || !this.bg)
            return;
        this.bg.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
        const nodes = this.bgNodes;
        this.bgNodes = [];
        setTimeout(() => {
            for (const n of nodes) {
                try {
                    if (typeof OscillatorNode !== 'undefined' && n instanceof OscillatorNode)
                        n.stop();
                    n.disconnect();
                }
                catch { }
            }
        }, 900);
    }
    /** 闪避：交互音把背景压到 0.25，随后回到 0.5 */
    duck() {
        const ctx = this.ctx;
        if (!ctx || !this.bg)
            return;
        const g = this.bg.gain;
        g.cancelScheduledValues(ctx.currentTime);
        g.setTargetAtTime(0.25, ctx.currentTime, 0.04);
        g.setTargetAtTime(0.5, ctx.currentTime + 0.15, 0.3);
    }
}
export const audio = new AudioEngine();

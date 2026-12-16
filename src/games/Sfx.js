// Game sounds made with the Web Audio API, so there are no extra audio files to download.
export default class Sfx {
    constructor(audioHandler) {
        this.audioHandler = audioHandler;
        this.context = audioHandler.listener.context;
        this.output = this.context.createGain();
        this.output.gain.value = 0.5;
        this.output.connect(this.context.destination);
        this.noiseBuffer = null;
    }

    get silent() {
        return this.audioHandler.effectsMuted || this.context.state !== 'running';
    }

    envelope(volume, duration, delay) {
        const start = this.context.currentTime + delay;
        const gain = this.context.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(Math.max(volume, 0.0002), start + 0.008); // zero is not allowed here
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        gain.connect(this.output);
        return { gain, start };
    }

    tone(frequency, duration, { type = 'sine', volume = 0.25, slideTo = null, delay = 0 } = {}) {
        if (this.silent) return;
        const { gain, start } = this.envelope(volume, duration, delay);
        const oscillator = this.context.createOscillator();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, start);
        if (slideTo) {
            oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
        }
        oscillator.connect(gain);
        oscillator.start(start);
        oscillator.stop(start + duration);
    }

    noise(duration, { volume = 0.3, frequency = 900, delay = 0 } = {}) {
        if (this.silent) return;
        if (!this.noiseBuffer) {
            this.noiseBuffer = this.context.createBuffer(1, this.context.sampleRate, this.context.sampleRate);
            const data = this.noiseBuffer.getChannelData(0);
            for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        }
        const { gain, start } = this.envelope(volume, duration, delay);
        const source = this.context.createBufferSource();
        const filter = this.context.createBiquadFilter();
        source.buffer = this.noiseBuffer;
        filter.type = 'lowpass';
        filter.frequency.value = frequency;
        source.connect(filter).connect(gain);
        source.start(start);
        source.stop(start + duration);
    }

    // step climbs a pentatonic scale, so streaks sound like they are building up
    collect(step = 0) {
        const scale = [0, 2, 4, 7, 9];
        const index = Math.min(step, 14);
        const semitones = scale[index % 5] + 12 * Math.floor(index / 5);
        const frequency = 523 * Math.pow(2, semitones / 12);
        this.tone(frequency, 0.16, { type: 'triangle', volume: 0.3 });
        this.tone(frequency * 2, 0.22, { volume: 0.1, delay: 0.03 });
    }

    bonus() {
        [659, 880, 1175].forEach((f, i) => this.tone(f, 0.2, { type: 'triangle', delay: i * 0.07 }));
    }

    bark() {
        [0, 0.16].forEach((delay) => {
            this.tone(420, 0.1, { type: 'sawtooth', volume: 0.22, slideTo: 170, delay });
            this.noise(0.08, { volume: 0.25, frequency: 1500, delay });
        });
    }

    bleat() {
        const base = 380 + Math.random() * 120;
        for (let i = 0; i < 5; i++) {
            this.tone(base + (i % 2) * 45, 0.07, { type: 'sawtooth', volume: 0.05, delay: i * 0.055 });
        }
    }

    splash(strength = 1) {
        this.noise(0.25 + strength * 0.25, { volume: 0.12 + strength * 0.2, frequency: 1400 });
        this.tone(420, 0.18, { volume: 0.06 * strength, slideTo: 140, delay: 0.05 });
    }

    paddle() { this.noise(0.22, { volume: 0.05, frequency: 900 }); }
    kick(strength = 1) { this.tone(190, 0.13, { volume: 0.16 + strength * 0.2, slideTo: 80 }); }
    boing() { this.tone(170, 0.35, { type: 'triangle', volume: 0.3, slideTo: 620 }); }
    wood(strength = 1) { this.tone(240 + Math.random() * 90, 0.08, { type: 'square', volume: 0.05 + strength * 0.07, slideTo: 130 }); }
    chime() { [1320, 1760].forEach((f, i) => this.tone(f + Math.random() * 40, 0.6, { volume: 0.07, delay: i * 0.05 })); }

    squeak() {
        this.tone(760, 0.09, { type: 'square', volume: 0.06, slideTo: 1250 });
        this.tone(1150, 0.1, { type: 'square', volume: 0.05, slideTo: 700, delay: 0.1 });
    }

    flutter() {
        for (let i = 0; i < 9; i++) {
            this.noise(0.05, { volume: 0.09 * (1 - i / 10), frequency: 1900, delay: i * 0.06 });
        }
    }

    jump() { this.tone(260, 0.2, { type: 'triangle', volume: 0.2, slideTo: 560 }); }
    swish() { this.noise(0.12, { volume: 0.1, frequency: 2400 }); }
    hurt() { this.tone(220, 0.3, { type: 'sawtooth', volume: 0.2, slideTo: 80 }); }
    thud() { this.tone(110, 0.22, { volume: 0.5, slideTo: 45 }); this.noise(0.14, { volume: 0.3, frequency: 500 }); }
    crash() { this.noise(0.5, { volume: 0.5, frequency: 1200 }); this.tone(160, 0.45, { type: 'square', volume: 0.15, slideTo: 40 }); }
    tick() { this.tone(660, 0.09, { type: 'square', volume: 0.07 }); }
    go() { this.tone(1320, 0.3, { type: 'square', volume: 0.08 }); }
    finish() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', delay: i * 0.11 })); }
}

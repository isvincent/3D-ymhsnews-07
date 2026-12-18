// -*- coding: utf-8 -*-
/**
 * 楊梅高中・時空新聞廣播總部 - Tone.js 互動音訊引擎
 * 以合成器與濾波噪音即時產生新聞台導播室氛圍、氣動膠囊開啟、報紙微縮膠卷與人物互動音效。
 */

class BroadcastAudioEngine {
  constructor() {
    this.enabled = true;
    this.ready = false;
    this.ambientStarted = false;
    this.masterGain = null;
    this.chimeSynth = null;
    this.uiSynth = null;
    this.airNoise = null;
    this.airFilter = null;
    this.ambientDrone = null;
    this.ambientLfo = null;
  }

  async init() {
    if (this.ready || typeof window.Tone === "undefined") return;
    try {
      await Tone.start();

      this.masterGain = new Tone.Gain(0.7).toDestination();

      const reverb = new Tone.Reverb({
        decay: 2.2,
        preDelay: 0.03,
        wet: 0.28,
      }).connect(this.masterGain);

      // 新聞台台呼／鐘聲合成器
      this.chimeSynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "triangle8" },
        envelope: { attack: 0.015, decay: 0.45, sustain: 0.15, release: 1.1 },
      }).connect(reverb);
      this.chimeSynth.volume.value = -10;

      // 介面與電報點擊音合成器
      this.uiSynth = new Tone.Synth({
        oscillator: { type: "sine" },
        envelope: { attack: 0.004, decay: 0.09, sustain: 0.0, release: 0.08 },
      }).connect(this.masterGain);
      this.uiSynth.volume.value = -14;

      // 氣動時空膠囊洩壓／開啟氣流聲
      this.airFilter = new Tone.Filter({
        type: "bandpass",
        frequency: 900,
        Q: 2.4,
      }).connect(reverb);

      this.airNoise = new Tone.NoiseSynth({
        noise: { type: "pink" },
        envelope: { attack: 0.03, decay: 0.36, sustain: 0.0, release: 0.2 },
      }).connect(this.airFilter);
      this.airNoise.volume.value = -16;

      // 導播室極低音量溫暖環境基底音
      const ambFilter = new Tone.Filter(220, "lowpass").connect(this.masterGain);
      this.ambientDrone = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "sine" },
        envelope: { attack: 2.0, decay: 1.0, sustain: 0.8, release: 2.5 },
      }).connect(ambFilter);
      this.ambientDrone.volume.value = -28;

      this.ready = true;
      this.startAmbient();
    } catch (err) {
      console.warn("Tone.js 音訊初始化略過：", err);
    }
  }

  startAmbient() {
    if (!this.ready || !this.enabled || this.ambientStarted) return;
    this.ambientStarted = true;
    this.ambientDrone.triggerAttack(["C2", "G2"]);
  }

  stopAmbient() {
    if (!this.ready || !this.ambientStarted) return;
    this.ambientDrone.releaseAll();
    this.ambientStarted = false;
  }

  async ensureStarted() {
    if (!this.ready) {
      await this.init();
    } else if (Tone.context.state !== "running") {
      await Tone.start();
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.ready) {
      if (this.enabled) this.init();
      return this.enabled;
    }
    if (this.enabled) {
      this.masterGain.gain.rampTo(0.7, 0.15);
      this.startAmbient();
      this.playTick(880);
    } else {
      this.stopAmbient();
      this.masterGain.gain.rampTo(0.0, 0.12);
    }
    return this.enabled;
  }

  playBootJingle() {
    if (!this.ready || !this.enabled) return;
    const now = Tone.now();
    // 新聞台開場四音台呼
    this.chimeSynth.triggerAttackRelease("G4", "8n", now);
    this.chimeSynth.triggerAttackRelease("C5", "8n", now + 0.13);
    this.chimeSynth.triggerAttackRelease("D5", "8n", now + 0.26);
    this.chimeSynth.triggerAttackRelease(["G5", "B4"], "2n", now + 0.4);
  }

  playTick(freq = 740) {
    if (!this.ready || !this.enabled) return;
    this.uiSynth.triggerAttackRelease(freq, "32n");
  }

  playCapsuleOpen(isFuture = false) {
    if (!this.ready || !this.enabled) return;
    const now = Tone.now();
    this.airFilter.frequency.setValueAtTime(isFuture ? 1400 : 680, now);
    this.airFilter.frequency.exponentialRampToValueAtTime(isFuture ? 520 : 1850, now + 0.35);
    this.airNoise.triggerAttackRelease("8n", now);

    if (isFuture) {
      this.chimeSynth.triggerAttackRelease(["D5", "A5"], "8n", now + 0.06);
    } else {
      this.chimeSynth.triggerAttackRelease("C5", "16n", now + 0.05);
      this.chimeSynth.triggerAttackRelease(["E5", "G5"], "4n", now + 0.16);
    }
  }

  playPdfLoad() {
    if (!this.ready || !this.enabled) return;
    const now = Tone.now();
    this.uiSynth.triggerAttackRelease("A5", "32n", now);
    this.uiSynth.triggerAttackRelease("E6", "16n", now + 0.07);
  }

  playCharacterGreeting(kind = "anchor") {
    if (!this.ready || !this.enabled) return;
    const now = Tone.now();
    if (kind === "anchor") {
      this.chimeSynth.triggerAttackRelease(["F4", "A4", "C5"], "8n", now);
      this.chimeSynth.triggerAttackRelease("F5", "8n", now + 0.14);
    } else if (kind === "reporter") {
      this.uiSynth.triggerAttackRelease("E5", "16n", now);
      this.uiSynth.triggerAttackRelease("G5", "16n", now + 0.09);
      this.uiSynth.triggerAttackRelease("B5", "8n", now + 0.18);
    } else {
      this.chimeSynth.triggerAttackRelease(["D4", "A4"], "4n", now);
    }
  }

  playVanHorn() {
    if (!this.ready || !this.enabled) return;
    const now = Tone.now();
    this.chimeSynth.triggerAttackRelease(["A4", "C#5"], "16n", now);
    this.chimeSynth.triggerAttackRelease(["A4", "C#5"], "8n", now + 0.14);
  }

  playEmblemChime() {
    if (!this.ready || !this.enabled) return;
    const now = Tone.now();
    this.chimeSynth.triggerAttackRelease(["C4", "G4", "E5"], "4n", now);
    this.chimeSynth.triggerAttackRelease(["G4", "B4", "G5"], "2n", now + 0.25);
  }
}

export const audioEngine = new BroadcastAudioEngine();

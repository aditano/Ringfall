/**
 * Dynamic layered music + original Gregorian-monk-style choir bed for the menu.
 * Procedural Web Audio only — not licensed Halo / CE audio.
 *
 * Sonic target (mood/form, not melody): CE menu’s dark male-choir chant bed
 * (Halo Theme Gregorian sections; serene Brothers in Arms ending cited on CE menu).
 * Menu: E-Dorian open phrases ~95 bpm, cathedral reverb, no percussion.
 */

export type MusicMode = 'menu' | 'explore' | 'combat' | 'victory' | 'silence'

type Voice = {
  osc: OscillatorNode
  gain: GainNode
  formant: BiquadFilterNode
  detune: number
}

export class MusicDirector {
  private ctx: AudioContext | null = null
  private musicBus: GainNode | null = null
  private dry: GainNode | null = null
  private revGain: GainNode | null = null
  private mode: MusicMode = 'silence'
  private intensity = 0
  private targetIntensity = 0
  private started = false
  private voices: Voice[] = []
  private pads: Array<{ osc: OscillatorNode; gain: GainNode }> = []
  private drone: { osc: OscillatorNode; gain: GainNode } | null = null
  private combatPulse: { osc: OscillatorNode; gain: GainNode; lfo: OscillatorNode } | null = null
  private percussionTimer: number | null = null
  private choirTimer: number | null = null
  private phraseIndex = 0

  /**
   * Original four-phrase chant in E Dorian (not a Halo transcription).
   * Each phrase: [root, third-ish, fifth-ish, high] as Hz for male choir register.
   * Held solemnly (~95 bpm feel via long phrase holds, not metronomic pulses).
   */
  private readonly menuPhrases: number[][] = [
    // I — rising open: E3 G3 A3 B3
    [164.81, 196.0, 220.0, 246.94],
    // II — settle: A3 F#3 E3 D3
    [220.0, 185.0, 164.81, 146.83],
    // III — arch: B3 A3 G3 E3
    [246.94, 220.0, 196.0, 164.81],
    // IV — resolve + high echo: E3 D3 B2 E4(soft)
    [164.81, 146.83, 123.47, 329.63],
  ]

  /** Quieter “Brothers”-flavored coda chords — serene fifths, original. */
  private readonly menuCoda: number[][] = [
    [164.81, 246.94, 329.63, 493.88],
    [146.83, 220.0, 293.66, 440.0],
    [130.81, 196.0, 261.63, 392.0],
    [164.81, 246.94, 329.63, 370.0],
  ]

  private readonly exploreChords = [
    [130.81, 164.81, 196, 261.63],
    [146.83, 174.61, 220, 293.66],
    [110, 164.81, 196, 246.94],
  ]
  private readonly combatChords = [
    [82.41, 123.47, 164.81, 246.94],
    [92.5, 138.59, 185, 277.18],
    [103.83, 155.56, 207.65, 311.13],
  ]

  private inCoda = false

  constructor(private getContext: () => AudioContext) {}

  attach(master: GainNode): void {
    this.ctx = this.getContext()
    if (this.musicBus) return
    this.musicBus = this.ctx.createGain()
    this.musicBus.gain.value = 0.34
    this.musicBus.connect(master)
  }

  setMode(mode: MusicMode): void {
    if (this.mode === mode) return
    this.mode = mode
    this.inCoda = false
    this.phraseIndex = 0
    if (!this.started && mode !== 'silence') this.startEngine()
    this.retargetLayers()
    this.applyMenuSpace()
  }

  /** 0..1 combat heat — drives percussion and brighter choir. */
  setIntensity(v: number): void {
    this.targetIntensity = Math.max(0, Math.min(1, v))
  }

  update(dt: number): void {
    this.intensity += (this.targetIntensity - this.intensity) * Math.min(1, dt * 1.8)
    if (!this.ctx || !this.combatPulse) return
    const t = this.ctx.currentTime
    const combatGain = this.mode === 'combat' ? 0.08 + this.intensity * 0.22 : this.intensity * 0.04
    this.combatPulse.gain.gain.setTargetAtTime(combatGain, t, 0.4)
    this.combatPulse.lfo.frequency.setTargetAtTime(1.5 + this.intensity * 4, t, 0.5)
  }

  private startEngine(): void {
    if (!this.ctx || !this.musicBus || this.started) return
    this.started = true
    const ctx = this.ctx
    const bus = this.musicBus

    const convolver = ctx.createConvolver()
    convolver.buffer = this.makeReverbImpulse(this.mode === 'menu' ? 3.2 : 2.4)
    const revGain = ctx.createGain()
    revGain.gain.value = this.mode === 'menu' ? 0.62 : 0.42
    this.revGain = revGain
    const dry = ctx.createGain()
    dry.gain.value = this.mode === 'menu' ? 0.55 : 0.72
    this.dry = dry
    dry.connect(bus)
    convolver.connect(revGain)
    revGain.connect(bus)

    // 6 detuned “monk” voices — formant peaks for male choir character
    const formants = [520, 780, 1100, 640, 900, 1280]
    for (let i = 0; i < 6; i++) {
      const osc = ctx.createOscillator()
      osc.type = i % 3 === 0 ? 'sawtooth' : i % 3 === 1 ? 'triangle' : 'sine'
      const formant = ctx.createBiquadFilter()
      formant.type = 'bandpass'
      formant.frequency.value = formants[i]!
      formant.Q.value = 4.5
      const low = ctx.createBiquadFilter()
      low.type = 'lowpass'
      low.frequency.value = 1800
      low.Q.value = 0.6
      const gain = ctx.createGain()
      gain.gain.value = 0.0001
      osc.connect(formant)
      formant.connect(low)
      low.connect(gain)
      gain.connect(dry)
      gain.connect(convolver)
      const detune = (i - 2.5) * 6 + (Math.random() - 0.5) * 3
      osc.detune.value = detune
      osc.start()
      this.voices.push({ osc, gain, formant, detune })
    }

    // Sub drone (E1 / E2) — ancient floor under the chant
    {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = 41.2
      const gain = ctx.createGain()
      gain.gain.value = 0.0001
      osc.connect(gain)
      gain.connect(dry)
      gain.connect(convolver)
      osc.start()
      this.drone = { osc, gain }
    }

    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      const gain = ctx.createGain()
      gain.gain.value = 0.0001
      osc.connect(gain)
      gain.connect(dry)
      gain.connect(convolver)
      osc.frequency.value = 55 * (i + 1)
      osc.start()
      this.pads.push({ osc, gain })
    }

    const pulse = ctx.createOscillator()
    pulse.type = 'sawtooth'
    pulse.frequency.value = 55
    const pg = ctx.createGain()
    pg.gain.value = 0.0001
    const pf = ctx.createBiquadFilter()
    pf.type = 'lowpass'
    pf.frequency.value = 400
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 2
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.15
    lfo.connect(lfoGain)
    lfoGain.connect(pg.gain)
    pulse.connect(pf)
    pf.connect(pg)
    pg.connect(dry)
    pulse.start()
    lfo.start()
    this.combatPulse = { osc: pulse, gain: pg, lfo }

    this.scheduleChoir()
    this.schedulePercussion()
    this.retargetLayers()
    this.applyMenuSpace()
  }

  private applyMenuSpace(): void {
    if (!this.ctx || !this.dry || !this.revGain) return
    const t = this.ctx.currentTime
    if (this.mode === 'menu') {
      this.dry.gain.setTargetAtTime(0.52, t, 0.8)
      this.revGain.gain.setTargetAtTime(0.68, t, 0.8)
    } else {
      this.dry.gain.setTargetAtTime(0.72, t, 0.8)
      this.revGain.gain.setTargetAtTime(0.4, t, 0.8)
    }
  }

  private scheduleChoir(): void {
    if (!this.ctx) return
    const tick = () => {
      if (!this.ctx || this.mode === 'silence') {
        this.choirTimer = window.setTimeout(tick, 2000)
        return
      }

      let chord: number[]
      let hold: number

      if (this.mode === 'menu') {
        // Four-phrase cycle, then a quieter coda pass (Brothers-in-Arms–adjacent calm)
        if (!this.inCoda) {
          chord = this.menuPhrases[this.phraseIndex]!
          this.phraseIndex = (this.phraseIndex + 1) % this.menuPhrases.length
          if (this.phraseIndex === 0) this.inCoda = true
          // ~95 bpm: ~4 beats per phrase at long breath (~2.5s) → held ~5–6.5s
          hold = 5200 + Math.random() * 1400
        } else {
          chord = this.menuCoda[this.phraseIndex % this.menuCoda.length]!
          this.phraseIndex = (this.phraseIndex + 1) % this.menuCoda.length
          if (this.phraseIndex === 0) this.inCoda = false
          hold = 6400 + Math.random() * 1600
        }
      } else {
        const chords = this.mode === 'combat' ? this.combatChords : this.exploreChords
        this.phraseIndex = (this.phraseIndex + 1) % chords.length
        chord = chords[this.phraseIndex]!
        hold = 3200 + Math.random() * 1200
      }

      const t = this.ctx.currentTime
      const n = this.voices.length
      for (let i = 0; i < n; i++) {
        const v = this.voices[i]!
        const base = chord[i % chord.length]!
        // Stack octaves for choir thickness; soft high on coda only
        const octave = i >= 4 && this.mode === 'menu' && this.inCoda ? 2 : i >= 4 ? 0.5 : 1
        const freq = base * octave * (1 + (Math.random() - 0.5) * 0.003)
        v.osc.frequency.setTargetAtTime(freq, t, this.mode === 'menu' ? 1.4 : 0.8)
        const menuVol = this.inCoda ? 0.028 + (i % 4) * 0.006 : 0.038 + (i % 4) * 0.009
        const vol =
          this.mode === 'menu'
            ? menuVol
            : this.mode === 'combat'
              ? 0.028 + this.intensity * 0.04
              : 0.022
        v.gain.gain.setTargetAtTime(vol, t, 1.4)
      }

      if (this.drone) {
        const root = chord[0]! / 4
        this.drone.osc.frequency.setTargetAtTime(root, t, 2)
        this.drone.gain.gain.setTargetAtTime(this.mode === 'menu' ? 0.07 : 0.03, t, 1.8)
      }

      for (let i = 0; i < this.pads.length; i++) {
        const p = this.pads[i]!
        p.osc.frequency.setTargetAtTime(chord[0]! / (i + 1), t, 1.5)
        p.gain.gain.setTargetAtTime(this.mode === 'menu' ? 0.05 : 0.032, t, 1.5)
      }

      this.choirTimer = window.setTimeout(tick, hold)
    }
    tick()
  }

  private schedulePercussion(): void {
    const tick = () => {
      if (!this.ctx || !this.musicBus) {
        this.percussionTimer = window.setTimeout(tick, 500)
        return
      }
      // Menu stays pure chant — no tribal pulse
      const active = this.mode !== 'menu' && (this.mode === 'combat' || this.intensity > 0.35)
      if (active) {
        this.thump(0.12 + this.intensity * 0.15)
        if (this.intensity > 0.55 && Math.random() > 0.4) {
          setTimeout(() => this.thump(0.08), 120)
        }
      }
      const interval =
        this.mode === 'combat' ? 420 - this.intensity * 160 : 900 - this.intensity * 300
      this.percussionTimer = window.setTimeout(tick, Math.max(220, interval))
    }
    tick()
  }

  private thump(gain: number): void {
    if (!this.ctx || !this.musicBus) return
    const t = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(90, t)
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.18)
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
    osc.connect(g)
    g.connect(this.musicBus)
    osc.start(t)
    osc.stop(t + 0.25)
  }

  private retargetLayers(): void {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    if (this.mode === 'silence') {
      for (const v of this.voices) v.gain.gain.setTargetAtTime(0.0001, t, 0.5)
      for (const p of this.pads) p.gain.gain.setTargetAtTime(0.0001, t, 0.5)
      if (this.drone) this.drone.gain.gain.setTargetAtTime(0.0001, t, 0.5)
      if (this.combatPulse) this.combatPulse.gain.gain.setTargetAtTime(0.0001, t, 0.5)
      return
    }
    if (this.mode === 'menu' && this.combatPulse) {
      this.combatPulse.gain.gain.setTargetAtTime(0.0001, t, 0.4)
    }
    if (this.mode === 'victory') {
      for (const v of this.voices) v.gain.gain.setTargetAtTime(0.06, t, 0.8)
      this.targetIntensity = 0.2
    }
  }

  private makeReverbImpulse(seconds: number): AudioBuffer {
    const ctx = this.ctx!
    const rate = ctx.sampleRate
    // Keep this short. A multi-second impulse filled with Math.pow on the
    // main thread froze the first click that started music.
    const length = Math.floor(rate * Math.min(seconds, 0.7))
    const buffer = ctx.createBuffer(2, length, rate)
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch)
      for (let i = 0; i < length; i++) {
        const t = 1 - i / length
        data[i] = (Math.random() * 2 - 1) * t * t
      }
    }
    return buffer
  }

  dispose(): void {
    if (this.choirTimer != null) clearTimeout(this.choirTimer)
    if (this.percussionTimer != null) clearTimeout(this.percussionTimer)
    for (const v of this.voices) {
      try {
        v.osc.stop()
      } catch {
        /* ignore */
      }
    }
    for (const p of this.pads) {
      try {
        p.osc.stop()
      } catch {
        /* ignore */
      }
    }
    if (this.drone) {
      try {
        this.drone.osc.stop()
      } catch {
        /* ignore */
      }
    }
    if (this.combatPulse) {
      try {
        this.combatPulse.osc.stop()
        this.combatPulse.lfo.stop()
      } catch {
        /* ignore */
      }
    }
  }
}

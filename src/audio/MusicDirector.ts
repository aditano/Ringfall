/**
 * Dynamic layered music + original Gregorian-monk-style title chant.
 * Procedural Web Audio only — not Halo OST samples or a transcription.
 *
 * Menu bed sonic target (quality bar, not a copy): CE main-menu Gregorian
 * vibe — dark male choir, E Dorian, four slow phrases, cathedral space.
 * Benchmark refs: Halo Theme chant / Brothers in Arms ending atmosphere.
 */

export type MusicMode = 'menu' | 'explore' | 'combat' | 'victory' | 'silence'

/** E Dorian degrees → Hz (male choir tessitura). */
const E_DORIAN = {
  e2: 82.41,
  b2: 123.47,
  e3: 164.81,
  fs3: 185.0,
  g3: 196.0,
  a3: 220.0,
  b3: 246.94,
  cs4: 277.18,
  d4: 293.66,
  e4: 329.63,
} as const

/**
 * Four original chant phrases (scale degrees as Hz melodies).
 * Open rising/falling contours — not the Halo Theme intervals.
 */
const MENU_PHRASES: number[][] = [
  [E_DORIAN.e3, E_DORIAN.g3, E_DORIAN.fs3, E_DORIAN.e3, E_DORIAN.b3],
  [E_DORIAN.b3, E_DORIAN.a3, E_DORIAN.g3, E_DORIAN.fs3, E_DORIAN.e3],
  [E_DORIAN.e3, E_DORIAN.fs3, E_DORIAN.g3, E_DORIAN.b3, E_DORIAN.a3],
  [E_DORIAN.b3, E_DORIAN.g3, E_DORIAN.fs3, E_DORIAN.e3, E_DORIAN.e3],
]

type ChoirVoice = {
  osc: OscillatorNode
  gain: GainNode
  formant: BiquadFilterNode
  detune: number
}

export class MusicDirector {
  private ctx: AudioContext | null = null
  private musicBus: GainNode | null = null
  private revGain: GainNode | null = null
  private mode: MusicMode = 'silence'
  private intensity = 0
  private targetIntensity = 0
  private started = false
  private voices: Array<{ osc: OscillatorNode; gain: GainNode; base: number }> = []
  private pads: Array<{ osc: OscillatorNode; gain: GainNode }> = []
  private drones: Array<{ osc: OscillatorNode; gain: GainNode }> = []
  private chantLead: ChoirVoice[] = []
  private combatPulse: { osc: OscillatorNode; gain: GainNode; lfo: OscillatorNode } | null = null
  private percussionTimer: number | null = null
  private choirTimer: number | null = null
  private phraseTimer: number | null = null
  private chordIndex = 0
  private phraseIndex = 0
  private noteIndex = 0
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
    if (!this.started && mode !== 'silence') this.startEngine()
    this.retargetLayers()
    if (mode === 'menu') {
      this.phraseIndex = 0
      this.noteIndex = 0
      this.bumpMenuPresence(true)
    } else {
      this.bumpMenuPresence(false)
    }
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

  private bumpMenuPresence(on: boolean): void {
    if (!this.ctx || !this.musicBus || !this.revGain) return
    const t = this.ctx.currentTime
    this.musicBus.gain.setTargetAtTime(on ? 0.4 : 0.32, t, 0.8)
    this.revGain.gain.setTargetAtTime(on ? 0.62 : 0.4, t, 0.8)
  }

  private startEngine(): void {
    if (!this.ctx || !this.musicBus || this.started) return
    this.started = true
    const ctx = this.ctx
    const bus = this.musicBus

    // Cathedral-ish space (short impulse — long buffers freeze the main thread)
    const convolver = ctx.createConvolver()
    convolver.buffer = this.makeReverbImpulse(0.7)
    const revGain = ctx.createGain()
    revGain.gain.value = 0.45
    this.revGain = revGain
    const dry = ctx.createGain()
    dry.gain.value = 0.68
    dry.connect(bus)
    convolver.connect(revGain)
    revGain.connect(bus)

    // Harmony choir voices (4)
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator()
      osc.type = i % 2 === 0 ? 'sine' : 'triangle'
      const gain = ctx.createGain()
      gain.gain.value = 0.0001
      const filt = ctx.createBiquadFilter()
      filt.type = 'lowpass'
      filt.frequency.value = 1100 + i * 180
      filt.Q.value = 0.65
      osc.connect(filt)
      filt.connect(gain)
      gain.connect(dry)
      gain.connect(convolver)
      osc.start()
      this.voices.push({ osc, gain, base: 110 })
    }

    // Unison chant lead — detuned sine/triangle stack with vowel formants
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator()
      osc.type = i === 1 ? 'triangle' : 'sine'
      const formant = ctx.createBiquadFilter()
      formant.type = 'bandpass'
      // Male “ah/oh” formant centers (approx)
      formant.frequency.value = i === 0 ? 520 : i === 1 ? 820 : 1180
      formant.Q.value = 4.5
      const gain = ctx.createGain()
      gain.gain.value = 0.0001
      osc.connect(formant)
      formant.connect(gain)
      gain.connect(dry)
      gain.connect(convolver)
      osc.start()
      this.chantLead.push({ osc, gain, formant, detune: (i - 1) * 7 })
    }

    // Open-fifth drone (E2 + B2) for monk-chant gravity
    for (const freq of [E_DORIAN.e2, E_DORIAN.b2]) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq
      const gain = ctx.createGain()
      gain.gain.value = 0.0001
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 420
      osc.connect(lp)
      lp.connect(gain)
      gain.connect(dry)
      gain.connect(convolver)
      osc.start()
      this.drones.push({ osc, gain })
    }

    // Deep pads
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

    // Combat pulse bed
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
    this.scheduleMenuPhrases()
    this.schedulePercussion()
    this.retargetLayers()
  }

  /** Slow four-phrase melodic chant for menu (~95 bpm feel, long held notes). */
  private scheduleMenuPhrases(): void {
    if (!this.ctx) return
    const tick = () => {
      if (!this.ctx) {
        this.phraseTimer = window.setTimeout(tick, 1500)
        return
      }
      if (this.mode !== 'menu') {
        for (const v of this.chantLead) {
          v.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.6)
        }
        this.phraseTimer = window.setTimeout(tick, 1800)
        return
      }

      const phrase = MENU_PHRASES[this.phraseIndex]!
      const note = phrase[this.noteIndex]!
      const t = this.ctx.currentTime
      const isPhraseEnd = this.noteIndex === phrase.length - 1

      for (const v of this.chantLead) {
        const freq = note * Math.pow(2, v.detune / 1200)
        v.osc.frequency.setTargetAtTime(freq, t, 0.35)
        // Soft attack each note; slightly louder on phrase peaks
        const peak = 0.055 + (this.noteIndex === 0 || isPhraseEnd ? 0.012 : 0)
        v.gain.gain.cancelScheduledValues(t)
        v.gain.gain.setTargetAtTime(peak, t, 0.25)
      }

      // ~95 bpm: each chant syllable ~1.25–1.6s; pause longer between phrases
      const holdMs = isPhraseEnd ? 2200 + Math.random() * 400 : 1250 + Math.random() * 280
      this.noteIndex += 1
      if (this.noteIndex >= phrase.length) {
        this.noteIndex = 0
        this.phraseIndex = (this.phraseIndex + 1) % MENU_PHRASES.length
      }
      this.phraseTimer = window.setTimeout(tick, holdMs)
    }
    tick()
  }

  private scheduleChoir(): void {
    if (!this.ctx) return
    const tick = () => {
      if (!this.ctx || this.mode === 'silence') {
        this.choirTimer = window.setTimeout(tick, 2000)
        return
      }

      if (this.mode === 'menu') {
        // Menu harmony: slow E–B open fifths + soft Dorian color tones
        const beds: number[][] = [
          [E_DORIAN.e2, E_DORIAN.b2, E_DORIAN.e3, E_DORIAN.b3],
          [E_DORIAN.e2, E_DORIAN.b2, E_DORIAN.g3, E_DORIAN.d4],
          [E_DORIAN.e2, E_DORIAN.a3, E_DORIAN.e3, E_DORIAN.b3],
          [E_DORIAN.e2, E_DORIAN.b2, E_DORIAN.fs3, E_DORIAN.e4],
        ]
        this.chordIndex = (this.chordIndex + 1) % beds.length
        const chord = beds[this.chordIndex]!
        const t = this.ctx.currentTime
        for (let i = 0; i < this.voices.length; i++) {
          const v = this.voices[i]!
          const freq = chord[i % chord.length]! * (1 + (Math.random() - 0.5) * 0.003)
          v.osc.frequency.setTargetAtTime(freq, t, 1.4)
          v.gain.gain.setTargetAtTime(0.028 + i * 0.006, t, 1.6)
        }
        for (let i = 0; i < this.pads.length; i++) {
          const p = this.pads[i]!
          p.osc.frequency.setTargetAtTime(E_DORIAN.e2 / (i + 1), t, 2)
          p.gain.gain.setTargetAtTime(0.07, t, 1.8)
        }
        for (const d of this.drones) {
          d.gain.gain.setTargetAtTime(0.09, t, 1.5)
        }
        this.choirTimer = window.setTimeout(tick, 5600 + Math.random() * 1600)
        return
      }

      // Non-menu: previous chord beds
      for (const d of this.drones) {
        d.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.8)
      }
      const chords = this.mode === 'combat' ? this.combatChords : this.exploreChords
      this.chordIndex = (this.chordIndex + 1) % chords.length
      const chord = chords[this.chordIndex]!
      const t = this.ctx.currentTime
      for (let i = 0; i < this.voices.length; i++) {
        const v = this.voices[i]!
        const freq = chord[i % chord.length]! * (1 + (Math.random() - 0.5) * 0.004)
        v.osc.frequency.setTargetAtTime(freq, t, 0.8)
        const vol =
          this.mode === 'combat' ? 0.03 + this.intensity * 0.04 : 0.025
        v.gain.gain.setTargetAtTime(vol, t, 1.2)
      }
      for (let i = 0; i < this.pads.length; i++) {
        const p = this.pads[i]!
        p.osc.frequency.setTargetAtTime(chord[0]! / (i + 1), t, 1.5)
        p.gain.gain.setTargetAtTime(0.035, t, 1.5)
      }
      this.choirTimer = window.setTimeout(tick, 3200 + Math.random() * 1200)
    }
    tick()
  }

  private schedulePercussion(): void {
    const tick = () => {
      if (!this.ctx || !this.musicBus) {
        this.percussionTimer = window.setTimeout(tick, 500)
        return
      }
      // Menu stays percussion-free (pure chant / Brothers-in-Arms-like serenity)
      const active =
        this.mode !== 'menu' && (this.mode === 'combat' || this.intensity > 0.35)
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
      for (const d of this.drones) d.gain.gain.setTargetAtTime(0.0001, t, 0.5)
      for (const c of this.chantLead) c.gain.gain.setTargetAtTime(0.0001, t, 0.5)
      if (this.combatPulse) this.combatPulse.gain.gain.setTargetAtTime(0.0001, t, 0.5)
      return
    }
    if (this.mode === 'victory') {
      for (const v of this.voices) v.gain.gain.setTargetAtTime(0.06, t, 0.8)
      this.targetIntensity = 0.2
    }
    if (this.mode !== 'menu') {
      for (const c of this.chantLead) c.gain.gain.setTargetAtTime(0.0001, t, 0.5)
      for (const d of this.drones) d.gain.gain.setTargetAtTime(0.0001, t, 0.5)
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
        const decay = 1 - i / length
        data[i] = (Math.random() * 2 - 1) * decay * decay * (ch === 0 ? 1 : 0.92)
      }
    }
    return buffer
  }

  dispose(): void {
    if (this.choirTimer != null) clearTimeout(this.choirTimer)
    if (this.phraseTimer != null) clearTimeout(this.phraseTimer)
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
    for (const d of this.drones) {
      try {
        d.osc.stop()
      } catch {
        /* ignore */
      }
    }
    for (const c of this.chantLead) {
      try {
        c.osc.stop()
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

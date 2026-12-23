import { clamp, mix, rnd, smooth } from './calendar.ts'
import { GO, LIGHT_ONE, LIGHT_STEP } from './grid.ts'
import { BOOST_CHARGE, type Car } from './drive.ts'
import type { Course } from './course.ts'
export const boundaries = [0, 65, 106, 148, 186, 224, 260, 287, 318]
export function gear(v: number) {
  let n = 1
  while (n < 8 && v * 3.6 >= boundaries[n]) n++
  return n
}
type Tone = { hz: AudioParam; gain: AudioParam }
function gain(ctx: BaseAudioContext, to: AudioNode, amount = 0) {
  const node = ctx.createGain()
  node.gain.value = amount
  node.connect(to)
  return node
}
function filter(ctx: BaseAudioContext, to: AudioNode, type: BiquadFilterType, hz: number, q: number) {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = hz
  f.Q.value = q
  f.connect(to)
  return f
}
function wave(ctx: BaseAudioContext, to: AudioNode, partials: number[]): Tone {
  const node = ctx.createOscillator(),
    volume = gain(ctx, to)
  const real = new Float32Array(partials.length + 1),
    im = new Float32Array(real.length)
  for (let i = 1; i < real.length; i++) {
    real[i] = Math.sin(i ** 2 * 3.61) * partials[i - 1]
    im[i] = Math.cos(i ** 2 * 3.61) * partials[i - 1]
  }
  node.setPeriodicWave(ctx.createPeriodicWave(real, im))
  node.connect(volume)
  node.start()
  return { hz: node.frequency, gain: volume.gain }
}
function set(p: AudioParam, x: number, t: number, fade = 0.03) {
  p.setTargetAtTime(x, t, fade)
}
export type AudioState = {
  field?: import('./pack.ts').Pack
  c: Car
  t: Course
  intro: number
  outro: number
  on: boolean
  music: boolean
  warmup?: { seconds: number; throttle: boolean }
  score?: number
}
export class Synth {
  ctx: BaseAudioContext
  master: GainNode
  engine: GainNode
  boost: Tone
  tires: Tone
  base: Tone
  intake: Tone
  gearbox: Tone
  air: GainNode
  skid: GainNode
  band: BiquadFilterNode
  song: GainNode
  impact: AudioBuffer
  echo: DelayNode
  loops = new Map<string, { source: AudioBufferSourceNode; level: GainNode }>()
  rivals: { source: AudioBufferSourceNode; level: GainNode; pan: StereoPannerNode }[] = []
  shiftTime = -1
  // Crossfade the end of a steady take into its head once at decode time.
  // The native Web Audio loop then has no per-frame scheduling jitter.
  loop(name: string, b: AudioBuffer) {
    const fade = Math.min(Math.floor(0.18 * b.sampleRate), Math.floor(b.length / 4))
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const samples = b.getChannelData(ch)
      for (let i = 0; i < fade; i++) {
        const a = (i / fade) * Math.PI * 0.5,
          end = samples.length - fade + i
        samples[end] = samples[end] * Math.cos(a) + samples[i] * Math.sin(a)
      }
    }
    const source = this.ctx.createBufferSource()
    source.buffer = b
    source.loop = true
    source.loopStart = fade / b.sampleRate
    const level = gain(this.ctx, this.engine)
    source.connect(level)
    source.start(0, source.loopStart)
    this.loops.set(name, { source, level })
    if (name === 'exhaust' || name === 'onload') {
      for (let i = name === 'exhaust' ? 0 : 1; i < 7; i += 2) {
        const source = this.ctx.createBufferSource(),
          pan = this.ctx.createStereoPanner()
        source.buffer = b
        source.loop = true
        source.loopStart = fade / b.sampleRate
        pan.connect(this.engine)
        const level = gain(this.ctx, pan)
        source.connect(level)
        source.start(0, source.loopStart + ((b.duration - source.loopStart) * i) / 8)
        this.rivals[i] = { source, level, pan }
      }
    }
  }
  layer(name: string, rate: number, amount: number, t: number) {
    const layer = this.loops.get(name)
    if (!layer) return
    set(layer.source.playbackRate, rate, t, 0.045)
    set(layer.level.gain, amount, t, name === 'wind' ? 0.13 : 0.032)
  }
  samples = new Map<string, AudioBuffer>()
  sliding = false
  voices = new Map<string, GainNode>()
  playFx(name: string, t: number, volume: number, pan = 0) {
    const buffer = this.samples.get(name)
    if (!buffer) return
    this.fadeFx(name, t)
    const source = this.ctx.createBufferSource(),
      stereo = this.ctx.createStereoPanner()
    source.buffer = buffer
    stereo.pan.value = pan
    stereo.connect(this.master)
    const level = gain(this.ctx, stereo, volume)
    this.voices.set(name, level)
    source.connect(level)
    source.onended = () => {
      if (this.voices.get(name) === level) this.voices.delete(name)
    }
    source.start(t)
  }
  fadeFx(name: string, t: number) {
    const level = this.voices.get(name)
    if (level) set(level.gain, 0, t, 0.046)
    this.voices.delete(name)
  }
  last = { intro: -1, g: 1, charge: 0, boost: 0, hits: 0, s: 0, ticks: 0, on: false, beat: -1, finish: 0 }
  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -10
    comp.ratio.value = 4
    comp.knee.value = 5
    comp.attack.value = 0.008
    comp.release.value = 0.17
    comp.connect(ctx.destination)
    this.master = gain(ctx, comp, 0)
    if (typeof window !== 'undefined')
      for (const name of [
        'pip',
        'buzzer',
        'metal',
        'skid',
        'surge',
        'stamp',
        'motor',
        'wind',
        'exhaust',
        'clutch',
        'selector',
        'onload',
        'gate',
      ]) {
        void fetch('/' + name + '.wav')
          .then((r) => r.arrayBuffer())
          .then((bytes) => ctx.decodeAudioData(bytes))
          .then((b) => {
            if (['motor', 'wind', 'exhaust', 'onload'].includes(name)) this.loop(name, b)
            else this.samples.set(name, b)
          })
          .catch(() => {})
      }
    this.song = gain(ctx, this.master, 0.55)
    this.engine = gain(ctx, this.master, 0.65)
    const tone = filter(ctx, this.engine, 'lowpass', 3140, 0.57)
    this.base = wave(
      ctx,
      tone,
      [
        0.72, 0.63, 0.12, 0.83, 0.28, 0.15, 0.18, 0.7, 0.06, 0.13, 0.17, 0.41, 0.1, 0.11, 0.13, 0.19, 0.09,
        0.08, 0.045, 0.16, 0.02, 0.05, 0.05, 0.074,
      ],
    )
    this.intake = wave(
      ctx,
      tone,
      [0.3, 0.7, 0.17, 1, 0.08, 0.09, 0.05, 0.39, 0.05, 0.11, 0.06, 0.25, 0.12, 0.02, 0.037, 0.18],
    )
    this.gearbox = wave(ctx, this.engine, [1, 0.15, 0.33, 0.13])
    this.boost = wave(ctx, this.engine, [1, 0.45, 0.19, 0.09])
    this.tires = wave(ctx, this.engine, [1, 0.32, 0.11, 0.32, 0.19, 0.06, 0.12, 0.07, 0.12, 0.09])
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = rnd(i + 193) * 2 - 1
    this.impact = buffer
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.start()
    this.air = gain(ctx, this.engine)
    src.connect(filter(ctx, this.air, 'lowpass', 1300, 0.48))
    this.skid = gain(ctx, this.engine)
    this.band = filter(ctx, this.skid, 'bandpass', 1280, 0.7)
    src.connect(this.band)
    this.echo = ctx.createDelay(1)
    this.echo.delayTime.value = 0.336
    this.echo.connect(gain(ctx, this.song, 0.19))
    this.echo.connect(gain(ctx, this.echo, 0.21))
  }
  hit(
    t: number,
    hz: number,
    amp: number,
    duration: number,
    shape: OscillatorType | 'noise' = 'sine',
    end = hz,
    pan = 0,
    send = false,
  ) {
    const ctx = this.ctx,
      dest = send ? this.song : this.master
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = pan
    stereo.connect(dest)
    if (send) stereo.connect(this.echo)
    const a = gain(ctx, stereo),
      vol = a.gain
    vol.setValueAtTime(0, t)
    vol.linearRampToValueAtTime(amp, t + 0.008)
    vol.exponentialRampToValueAtTime(0.00015, t + duration)
    if (shape === 'noise') {
      const n = ctx.createBufferSource()
      n.buffer = this.impact
      const b = filter(ctx, a, 'bandpass', hz, 1.54)
      b.frequency.setValueAtTime(hz, t)
      b.frequency.exponentialRampToValueAtTime(end, t + duration)
      n.connect(b)
      n.start(t)
      n.stop(t + duration + 0.03)
    } else {
      const o = ctx.createOscillator()
      o.type = shape
      o.frequency.setValueAtTime(hz, t)
      o.frequency.exponentialRampToValueAtTime(end, t + duration)
      o.connect(a)
      o.start(t)
      o.stop(t + duration + 0.015)
    }
  }
  music(t: number, beat: number, year: Course, c: Car) {
    // 134 bpm original score. Each crossing of the calendar changes the
    // upper notes and stereo position. Empty days leave a melodic rest.
    const bar = Math.floor(beat / 16),
      i = beat % 16,
      d = year.dayAt(c.s)
    const root = [41.203, 32.703, 36.708, 30.868, 41.203, 32.703, 48.999, 36.708][bar % 8]
    const echo = (f: number, a: number, len: number, p = 0) =>
      this.hit(t, f, a, len, 'triangle', f * 1.003, p, true)
    if (i % 2 === 0) {
      this.hit(t, 144, 0.41, 0.22, 'sine', 33, 0, true)
      this.hit(t, 2100, 0.105, 0.052, 'noise', 516, 0, true)
      this.hit(t + 0.099, root * (i === 6 ? 1.5 : 1), 0.221, 0.198, 'triangle', root, 0, true)
    }
    if (i % 4 === 2) {
      this.hit(t, 1880, 0.166, 0.18, 'noise', 649, 0.17, true)
      this.hit(t + 0.012, 2430, 0.105, 0.17, 'noise', 630, -0.23, true)
      this.hit(t, 210, 0.092, 0.1, 'sine', 162, 0, true)
    }
    if (i % 2 === 1) {
      this.hit(t, 9300, 0.086, 0.119, 'noise', 6900, i % 4 === 1 ? -0.48 : 0.48, true)
      this.hit(t, 2 * root, 0.114, 0.282, 'triangle', 2 * root, 0, true)
    }
    if (!i) {
      for (const partial of [4, 6, 9, 12]) echo(root * partial, 0.045, 3.18, ((partial % 3) - 1) * 0.34)
    }
    if (d.n) {
      const step = [0, 3, 7, 10, 12, 15, 19][(d.n + d.r) % 7]
      echo(root * 8 * 2 ** (step / 12), i % 3 ? 0.073 : 0.096, 0.394, (d.r - 3) * 0.218)
      if (i % 8 === 3) echo(root * 12, 0.046, 0.85, -0.63)
    }
  }
  update(state: AudioState, t = this.ctx.currentTime) {
    const { intro, outro, c, on, music } = state
    const last = this.last
    if (!on) {
      for (const key of this.voices.keys()) this.fadeFx(key, t)
      this.sliding = false
      if (last.on) set(this.master.gain, 0, t, 0.026)
      last.on = false
      return
    }
    const g = gear(c.v),
      km = Math.abs(c.v) * 3.6,
      u = clamp((km - boundaries[g - 1]) / (boundaries[g] - boundaries[g - 1]))
    this.rivals.forEach(({ source, level, pan }, i) => {
      const other = state.field?.[i]?.car
      if (!other || other.finish || other.respawnAt) {
        set(level.gain, 0, t)
        return
      }
      const ds = other.s - c.s,
        du = other.u - c.u,
        d = Math.hypot(ds, du, 2)
      const approach = ((c.v - other.v) * ds) / d
      const n = gear(other.v),
        rpm = clamp((other.v * 3.6 - boundaries[n - 1]) / (boundaries[n] - boundaries[n - 1]))
      set(
        source.playbackRate,
        (0.69 + rpm * 0.67 + i * 0.022) * clamp(1 + approach / 343, 0.84, 1.17),
        t,
        0.048,
      )
      set(pan.pan, clamp((du * 1.5) / d, -0.92, 0.92), t, 0.035)
      set(
        level.gain,
        (smooth(80, 32, d) * (0.29 + other.cameraBoost * 0.065)) / (1 + (d / 10) ** 1.6),
        t,
        0.055,
      )
    })
    const progress = (state.warmup?.seconds ?? intro) + c.ticks / 120 + outro
    const engineUp = smooth(3.77, 5.58, intro) * smooth(1.96, 0, outro)
    if (!last.on || last.ticks > c.ticks || intro < last.intro) {
      set(this.master.gain, 0.615, t, 0.045)
      last.intro = intro - 0.031
      last.g = g
      last.hits = c.hits
      last.charge = c.charge
      last.boost = c.boost
      last.beat = -1
      last.finish = c.finish
      last.s = c.s
      last.on = true
    }
    if (c.scoredAt > last.ticks && c.scoredAt <= c.ticks) this.playFx('metal', t, 0.94)
    const launchMix = c.respawnAt ? 0.11 : intro >= GO ? 0.38 + 0.62 * smooth(14, 54, c.ticks) : 1
    set(this.engine.gain, launchMix * engineUp * (state.score === undefined ? 1 : 0.673), t, 0.04)
    set(this.song.gain, state.score ?? (music ? 0.533 : 0), t, 0.12)
    if (last.intro < 0.1 && intro >= 0.1) this.hit(t, 361, 0.17, 0.29, 'triangle', 805)
    if (last.intro < 1.48 && intro >= 1.48) {
      this.hit(t, 317, 0.26, 2.85, 'noise', 6420)
      this.hit(t, 76, 0.22, 2.93, 'sine', 174)
    }
    for (let i = 0; i < 5; i++) {
      const ts = LIGHT_ONE + LIGHT_STEP * i
      if (last.intro < ts && intro >= ts && intro < ts + 0.27) this.playFx('pip', t, 0.74)
    }
    if (last.intro < GO && intro >= GO) {
      this.playFx('buzzer', t, 1.12)
    }
    if (c.s > last.s && c.s - last.s < 24) {
      const track = state.t,
        cal = track.cal
      const passed = (station: number) => station > last.s && station <= c.s
      const day = track.dayAt(c.s)
      const major =
        (cal.peak >= 0 && passed(track.dayS(cal.peak))) ||
        (cal.streak?.length >= 3 && passed(track.dayS(cal.streak.start)))
      const highlight =
        day.level === 4 &&
        passed(track.dayS(day.id)) &&
        cal.days.slice(Math.max(0, day.id - 6), day.id).every((d) => d.level !== 4)
      if (major || highlight || track.crossings.some((b) => passed(b.s)))
        this.playFx('gate', t, major ? 0.64 : 0.37, clamp(c.u / 10, -0.6, 0.6))
    }
    if (c.perfectAt > last.ticks && c.perfectAt <= c.ticks) this.playFx('stamp', t, 0.64)
    const shift = g !== last.g
    if (shift && engineUp > 0.82) {
      if (t - this.shiftTime > 0.27) {
        this.playFx('clutch', t, g > last.g ? 0.62 : 0.44, -0.12)
        this.playFx('selector', t + 0.022, g > last.g ? 0.36 : 0.3, 0.19)
        this.shiftTime = t
      }
    }
    if (c.hits > last.hits) {
      const impact = 0.12 + 0.88 * Math.sqrt(c.impact)
      this.playFx(
        'metal',
        t,
        0.79 * impact,
        c.ticks - c.bumpAt < 20 ? c.bumpSide * 0.76 : Math.sign(c.u) * 0.76,
      )
      this.hit(t, 680, 0.465 * impact, 0.538, 'noise', 189, Math.sign(c.u) * 0.61)
      this.hit(t, 103, 0.39 * impact, 0.269, 'sine', 41)
    }
    // One quiet cue lets a driver keep looking at the exit as the meter turns lime.
    if (c.chargeUntil && last.charge < BOOST_CHARGE && c.charge >= BOOST_CHARGE)
      this.hit(t, 1319, 0.105, 0.18, 'sine', 1321)
    if (!c.nitroActive) this.fadeFx('surge', t)
    const sliding = Math.abs(c.slip) > (this.sliding ? 0.16 : 0.37)
    if (sliding && !this.sliding) this.playFx('skid', t, 0.36, c.slip * 0.65)
    if (!sliding) this.fadeFx('skid', t)
    this.sliding = sliding
    if (c.charge > 0 && !last.charge) this.playFx('gate', t, 0.12)
    if (c.refundAt > last.ticks && c.refundAt <= c.ticks) this.playFx('stamp', t, 0.35)
    if (c.earnedAt > last.ticks && c.earnedAt <= c.ticks) this.playFx('stamp', t, 0.56)
    if (c.boost > last.boost + 0.45 && c.nitroActive) this.playFx('surge', t, 0.49)
    if (c.boost > last.boost + 0.45) {
      this.hit(t, 1440, 0.385, 0.55, 'noise', 7580)
      this.hit(t, 80, 0.19, 0.28, 'sine', 188)
    }
    if (c.finish && !last.finish) {
      for (const [i, f] of [392, 494, 587, 784].entries())
        this.hit(t + i * 0.115, f, 0.238, 1.31, 'triangle')
      this.hit(t, 200, 0.215, 0.692, 'noise', 6397)
    }
    if (Math.floor(c.s / 62) > Math.floor(last.s / 62) && c.v > 22) {
      this.hit(t, 370, 0.084, 0.29, 'noise', 108, Math.floor(c.s / 62) % 2 ? -0.57 : 0.57)
    }
    const beat = Math.floor(((c.ticks / 120) * 134) / 30 + 0.0001)
    if (music && state.score === undefined && intro >= GO && !c.finish && beat !== last.beat) {
      this.music(t, beat, state.t, c)
      last.beat = beat
    }
    const rev =
      intro < GO
        ? 25 +
          17 * smooth(5.4, GO, intro) +
          9 * Math.sin(progress * 10) +
          (state.warmup?.throttle ? smooth(5.28, 5.88, intro) * (24 + 3.6 * Math.sin(29 * progress)) : 0)
        : mix(g === 1 ? 27 : 79, 116, u)
    const speed = clamp(km / 280),
      load = clamp((c.v < 0 ? -c.accel : c.accel) / 11 + 0.35),
      slip = Math.abs(c.slip)
    const pitch = rev * (1 + 0.007 * Math.sin(progress * 21) + 0.0017 * Math.sin(progress * 45))
    const power = shift ? 0.06 : 0.21 + 0.118 * load + 0.073 * speed
    const rpm = clamp((rev - 25) / 91)
    const torque = 0.48 + 0.52 * smooth(0.01, 0.108, t - this.shiftTime)
    const throttle = 0.54 + 0.46 * load
    // Keep the block audible on overrun. The exhaust opens under load
    // and the interior recording carries the upper harmonics through shifts.
    const flare = c.perfect ? 0.075 : 0
    const revMatch = g < last.g ? 0.09 : 0
    const rate = 0.56 + rpm * 0.84 + flare + revMatch
    this.layer('motor', 0.78 + 0.58 * rpm, (0.95 - 0.45 * rpm) * (0.62 + 0.38 * load), t)
    this.layer('exhaust', rate * 1.21, torque * (0.38 + 0.49 * load + 0.22 * c.cameraBoost), t)
    this.layer(
      'onload',
      rate,
      torque * throttle * smooth(0.19, 0.78, rpm) * (0.7 + 0.23 * c.cameraBoost + 0.09 * slip),
      t,
    )
    this.layer(
      'wind',
      0.68 + 0.42 * speed + 0.13 * c.cameraBoost,
      speed * speed * (0.42 + 0.39 * c.cameraBoost),
      t,
    )
    const blend = this.loops.has('onload') ? 0 : 1
    set(this.base.hz, pitch, t, 0.028)
    set(this.base.gain, power * blend, t, 0.016)
    set(this.intake.hz, pitch * 0.989, t, 0.044)
    set(this.intake.gain, power * blend * 0.44, t, 0.026)
    set(this.gearbox.hz, pitch * (c.v < 0 ? 10.9 : 6.91), t, 0.072)
    set(this.gearbox.gain, speed * (c.v < 0 ? 0.08 : 0.003), t)
    set(this.air.gain, 0.045 + (this.loops.has('wind') ? 0.13 : 0.354) * speed, t, 0.11)
    set(this.skid.gain, 0.012 + 0.19 * slip + 0.32 * c.impact + (c.boost ? 0.171 : 0), t)
    set(this.band.frequency, 915 + 480 * slip + (c.boost ? 1150 : 0), t)
    set(this.tires.hz, 704 + 56 * Math.sin(progress * 47) + 177 * slip, t, 0.024)
    set(this.tires.gain, 0.007 * slip, t)
    set(this.boost.hz, 510 + 310 * clamp(c.boost), t, 0.08)
    set(this.boost.gain, c.boost ? 0.002 : 0, t)
    Object.assign(last, {
      intro,
      g,
      charge: c.charge,
      boost: c.boost,
      hits: c.hits,
      s: c.s,
      ticks: c.ticks,
      finish: c.finish,
    })
  }
}
let audio: AudioContext | undefined, motor: Synth | undefined
export function startAudio() {
  try {
    if (!audio) {
      audio = new AudioContext()
      motor = new Synth(audio)
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {})
  } catch {}
}
export function soundFrame(s: AudioState) {
  motor?.update(s)
}
export function clickSound() {
  if (motor) {
    const t = motor.ctx.currentTime
    set(motor.master.gain, 0.58, t, 0.012)
    motor.hit(t, 624, 0.18, 0.185, 'triangle')
    motor.hit(t + 0.088, 936, 0.15, 0.26, 'sine')
  }
}

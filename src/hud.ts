import { badgeColorFor, blueCar, redCar, colorFor } from './livery.ts'
import { circuitName, trackLabel, TODAYS_RECORD } from './labels.ts'
import { boundaries, gear } from './sound.ts'
import { GO } from './grid.ts'
import { wordmark } from './identity.ts'
import { Vector3 } from 'three'
import { palette, clamp, smooth, ease, mix, weekDays } from './calendar.ts'

import { radar, type Marker } from './radar.ts'
import { offset, type Course } from './course.ts'
import {
  time,
  gap,
  HZ,
  brakeMargin,
  TANK,
  inReverse,
  BOOST_CHARGE,
  BOOST_DURATION,
  PERFECT_OPEN,
  PERFECT_CLOSE,
  perfectWindow,
  type Car,
} from './drive.ts'
import { aperture, type MirrorBox } from './mirror.ts'
import type { Practice } from './practice.ts'
import { msAt, type Replay } from './replay.ts'
import { drawInk } from './ink.ts'
import type { World } from './world.ts'
import type { Ghost } from './car.ts'
export const red = '#f33919',
  ink = '#092922',
  paper = '#f6f3e8',
  acid = '#d2ff47'
const mono = '"IBM Plex Mono", monospace',
  cond = 'Anton,Impact,sans-serif',
  sans = '"Instrument Sans",sans-serif'
const light = '#fffef3',
  dim = '#69756b',
  navy = 'rgba(4,24,24,.87)',
  blue = '#8cecfe'
const fmt = (v: number) => v.toLocaleString('en-US')
export const source = (t: Course) =>
  t.cal.data.origin === 'demo' ? 'Built-in' : t.cal.data.origin === 'import' ? 'Import' : 'GitHub'
export function meter(v: number) {
  return (v / 1000).toFixed(2) + ' km'
}
export function fitLabel(s: string, n: number) {
  return s.length <= n ? s : s.slice(0, Math.max(1, n - 1)) + '…'
}
type View = 'home' | 'ready' | 'race' | 'podium' | 'watch' | 'map'
export type Status = {
  origin?: DOMRect
  mirror?: MirrorBox
  practice?: Practice
  view: View
  intro: number
  outro: number
  car: Car
  elapsed: number
  ghost?: Ghost
  gap?: number
  ghostName?: string
  recordTime?: number
  live?: boolean
  friend?: {
    seat: number
    lead: number
    gapMs?: number
    hidden: boolean
    warning: string
    waiting: boolean
    cover: number
  }
  badge?: string
  history?: Replay
  reduced: boolean
  touch: boolean
  hover: number
  autogas: boolean
  capture?: boolean
  loop?: boolean
  seekable?: boolean
  gamepad?: boolean
  pressed?: (key: string) => boolean
}
function rounded(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  col: string,
) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fillStyle = col
  g.fill()
}
export class Hud {
  ctx: CanvasRenderingContext2D
  world: World
  W = 0
  H = 0
  mapBox = [0, 0, 0, 0]
  turnBox: number[] | undefined
  constructor(canvas: HTMLCanvasElement, world: World) {
    this.ctx = canvas.getContext('2d')!
    this.world = world
  }
  resize(w: number, h: number, scale: number) {
    const g = this.ctx
    this.W = w
    this.H = h
    g.canvas.width = Math.round(w * scale)
    g.canvas.height = Math.round(h * scale)
    g.setTransform(scale, 0, 0, scale, 0, 0)
  }
  get geometry() {
    const w = this.world.gridSize(),
      u = w / 53
    return { w, u, x: (this.W - w) / 2, y: this.world.compact ? this.H / 2 : (this.H - u * 7) / 2 }
  }
  hit(x: number, y: number) {
    const rect = this.geometry
    y -= this.ctx.canvas.getBoundingClientRect().top
    const u = (x - rect.x) / rect.u,
      v = (y - rect.y) / rect.u
    if (u < 0 || v < 0 || v >= 7 || u >= 53) return -1
    return Math.floor(u) * 7 + Math.floor(v) - this.world.track.cal.pad
  }
  text(
    s: string,
    x: number,
    y: number,
    size: number,
    col = ink,
    align: CanvasTextAlign = 'left',
    font = mono,
    weight = 500,
    max = 5000,
  ) {
    const g = this.ctx
    g.fillStyle = col
    g.textAlign = align
    g.textBaseline = 'middle'
    g.font = weight + ' ' + size + 'px ' + font
    g.fillText(s, x, y, max)
  }
  rule(x: number, y: number, b: number, a: number, col: string, w = 1) {
    const g = this.ctx
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(b, a)
    g.strokeStyle = col
    g.lineWidth = w
    g.stroke()
  }
  grid(st: Status) {
    const g = this.ctx,
      t = this.world.track,
      { w, u, x, y } = this.geometry,
      H = this.H,
      W = this.W
    const cal = t.cal,
      small = W < 640,
      tiny = H < 520
    const fs = clamp(W / 112, 10, 14),
      sm = Math.max(10, fs - 1)
    const home = st.view === 'home',
      bottom = y + u * 7,
      playing = st.view === 'race' || st.view === 'watch'
    const n = cal.months.length,
      move = st.intro > 1.47 && !st.outro && playing
    const key = small ? 10 : fs
    if (move) g.globalAlpha *= smooth(1.69, 1.48, st.intro)
    if (!home) {
      const y1 = y - (tiny ? 34 : small ? 46 : 53)
      const demo = cal.data.origin === 'demo'
      const who = demo && st.capture ? trackLabel(cal.data) : circuitName(cal.data)
      const githubIntro = cal.data.origin === 'github' && playing && !st.outro && !st.capture
      const label = demo || githubIntro ? '' : source(t).toUpperCase()
      const sw = label ? label.length * (key * 0.613) + 25 : 0
      if (label) {
        rounded(g, x, y1 - 10, sw - 9, 20, 3, ink)
        this.text(label, x + (sw - 9) / 2, y1 + 0.55, key, paper, 'center')
      }
      const total = fmt(cal.total) + (cal.total === 1 ? ' contribution' : ' contributions')
      const ttl = w * (tiny ? 0.298 : small ? 0.473 : 0.4)
      const handleRoom = Math.max(1, tiny ? w * 0.34 - sw - 2 : Math.min(w * 0.49, w - ttl - sw - 10))
      this.text(
        fitLabel(who, Math.floor((handleRoom / (key + 2)) * 1.69)),
        x + sw,
        y1 + 0.5,
        key + 2,
        ink,
        'left',
        sans,
        720,
        handleRoom,
      )
      this.text(total, x + w, y1 + 0.5, key + 2, ink, 'right', sans, 640, ttl)
      if (tiny) this.text(cal.range, W * 0.5, y1 + 0.5, sm, dim, 'center', mono, 500, w * 0.316)
    }
    let prev = -90
    cal.months.forEach((d, i) => {
      if (!i && n > 12 && cal.months[1].w * u < fs * 2.8) return
      const lx = x + (d.w + 0.06) * u
      if (lx - prev < (small ? 18 : fs * 2.44)) return
      this.text(
        d.month.toUpperCase(),
        lx,
        y - (tiny ? 10 : small ? 14 : 17),
        sm,
        dim,
        'left',
        mono,
        500,
        small ? u * 3.66 : 90,
      )
      prev = lx
    })
    if (!small)
      for (const r of [1, 3, 5])
        this.text(weekDays[r].slice(0, W < 960 ? 1 : 3), x - 13, y + u * (r + 0.5), sm, dim, 'right')
    if (!tiny) {
      this.text(
        cal.range,
        x,
        bottom + (small ? 19 : 24),
        sm,
        dim,
        'left',
        mono,
        500,
        w * (small ? 0.72 : 0.54),
      )
      const side = small ? 9 : clamp(u * 0.63, 10, 15)
      if (st.seekable && W > 854) this.text('PICK A DAY TO REPLAY', W * 0.5, bottom + 24, sm, ink, 'center')
      if (!small) this.text('Less', x + w - 5 * (side + 3) - 59, bottom + 24, sm, dim, 'right')
      if (!small) this.text('More', x + w, bottom + 24, sm, dim, 'right')
      palette.forEach((color, i) =>
        rounded(
          g,
          x + w - (5 - i) * (side + 3) - (small ? 0 : 47),
          bottom + (small ? 19 : 24) - side / 2,
          side,
          side,
          2,
          color,
        ),
      )
    }
    if (!playing) this.hoverDay(st)
  }
  hoverDay(st: Status) {
    const t = this.world.track
    const d = t.cal.days[st.hover]
    if (d) {
      const { x, y, u } = this.geometry,
        { ctx: g, W } = this
      const ax = x + (d.w + 0.5) * u,
        ay = y + (d.r + 0.5) * u
      const stamp = st.seekable && st.history ? '  /  ' + time(st.history.timeAt(t.dayS(d.id))) : ''
      const line = d.label + ' · ' + fmt(d.n) + (d.n === 1 ? ' contribution' : ' contributions') + stamp
      g.strokeStyle = red
      g.lineWidth = 2
      g.beginPath()
      g.roundRect(ax - u * 0.5, ay - u * 0.5, u, u, u * 0.16)
      g.stroke()
      const width = Math.min(W - 10, line.length * 7.4 + 26),
        xx = clamp(ax, 5 + width / 2, W - 5 - width / 2)
      // Keep the track caption clear while inspecting the first few rows.
      const compact = this.world.compact
      const height = compact ? clamp(u * 3, 23, 31) : 31
      let top = ay - u * 0.52 - height - (compact ? 5 : 8)
      if (compact && top < y - 3) top = d.r < 4 ? ay + u * 0.52 + 5 : y - 3
      rounded(g, xx - width / 2, top, width, height, 4, ink)
      this.text(line, xx, top + (height + 1) / 2, 12, paper, 'center', mono, 500, width - 12)
    }
  }
  line(st: Status) {
    const { ctx: g, world: world } = this,
      { W, H } = this,
      t = world.track
    const proj = new Vector3(),
      out = st.outro
    const trail = out || st.view === 'podium' ? 1 : ease(0.07, 1.5, st.intro)
    if (!trail) return
    g.save()
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.globalAlpha *= out ? smooth(1.34, 2.31, out) : smooth(2.89, 2.24, st.intro)
    const width = world.compact
      ? mix(clamp(W / 442, 1.75, 4), clamp(world.gridSize() / 296, 1.5, 2.2), smooth(2.42, 3.28, out))
      : clamp(W / 442, 1.75, 4)
    let tx = -10,
      ty = -10
    g.beginPath()
    const mark = (p: { x: number; y: number; z: number }) => {
      proj.copy(p).project(world.camera)
      tx = ((proj.x + 1) * W) / 2
      ty = ((1 - proj.y) * H) / 2
      g.lineTo(tx, ty)
    }
    if (out && st.history) {
      const frames = st.history.samples
      for (let i = 0; i < frames.length; i += 6) {
        const c = frames[i]
        mark(offset(t.at(c.s), c.u))
      }
      mark(t.at(t.length))
    } else {
      for (let i = 0; i < t.knots.length; i += 4) {
        const p = t.knots[i]
        if (p.s > t.length * trail) break
        mark(p)
      }
    }
    if (world.art !== 'Original' && !world.compact) {
      g.save()
      g.translate(-width * 0.6, width * 1.2)
      g.strokeStyle = '#0dcbd5'
      g.lineWidth = width * 1.6
      g.stroke()
      g.restore()
    }
    g.strokeStyle = world.sheet
    g.lineWidth = width + 2
    g.stroke()
    g.strokeStyle = red
    g.lineWidth = width
    g.stroke()
    g.fillStyle = red
    g.strokeStyle = light
    g.lineWidth = 1.5
    g.beginPath()
    if (!out && !st.reduced && st.intro < 2.4) {
      g.save()
      g.strokeStyle = blue
      g.shadowColor = blue
      g.shadowBlur = 13
      g.lineWidth = width * 0.85
      g.arc(tx, ty, width * (3 + 4 * smooth(1.35, 2.4, st.intro)), 0, Math.PI * 2)
      g.stroke()
      g.restore()
      g.beginPath()
    }
    g.arc(tx, ty, width * 1.58, 0, 2 * Math.PI)
    g.fill()
    g.stroke()
    g.restore()
  }
  // Layered dry-brush swipes with a broken edge and registration marks.
  tag(w: number, h: number, col: string) {
    const g = this.ctx
    g.fillStyle = col
    g.beginPath()
    g.moveTo(-8, h * 0.24)
    g.lineTo(14, 1)
    g.lineTo(w + 14, -3)
    g.lineTo(w - 3, h * 0.45)
    g.lineTo(w + 5, h * 0.35)
    g.lineTo(w - 9, h)
    g.lineTo(-12, h + 3)
    g.lineTo(4, h * 0.69)
    g.lineTo(-14, h * 0.8)
    g.closePath()
    g.fill()
    for (let i = 0; i < 16; i++) {
      const x = i % 2 ? w - 9 : -8,
        y = (((i * 13) % 17) / 17) * h
      this.plate(x - (i % 2 ? 0 : i % 7), y, 5 + ((i * 19) % 11), 1 + (i % 3), col)
      g.fillRect(x + (i % 2 ? 22 : -14) + (i % 6), y, 1 + (i % 3), 1 + (i % 3))
    }
  }
  timing(st: Status) {
    const g = this.ctx,
      t = this.world.track,
      c = st.car,
      W = this.W,
      H = this.H
    const short = H < 530,
      portrait = W / H <= 1.1
    const m = clamp(W * 0.028, 14, 50),
      ui = clamp(Math.min(W / 1280, H / 810), 0.75, 1.45)
    const ms = st.practice?.elapsed ?? msAt(c)
    const field: Marker[] = []
    field.push(...this.world.pack)
    if (!field.length && (st.ghost || st.gap !== undefined))
      field.push({
        name: st.friend ? colorFor(1 - st.friend.seat).toUpperCase() : st.ghostName || 'GHOST',
        u: st.ghost?.u,
        s: st.ghost?.s ?? -Infinity,
        color: st.friend ? (st.friend.seat ? redCar : blueCar) : '#ff397f',
        delta: -(st.gap ?? 0),
      })
    const timeLabel =
      st.view === 'watch'
        ? st.ghostName === 'CPU'
          ? 'CPU  /  REPLAY'
          : 'REPLAY'
        : st.friend
          ? this.world.pack.length > 1
            ? 'ONLINE  ·  ' + (this.world.pack.length + 1) + 'P'
            : 'LIVE  ·  DUEL'
          : st.live
            ? 'LIVE  ·  ' + (st.badge || 'DUEL')
            : st.badge || 'TIME TRIAL'
    g.save()
    let grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, '#0015149c')
    grad.addColorStop(0.25, '#00161404')
    grad.addColorStop(0.53, '#07171100')
    grad.addColorStop(1, '#010e1289')
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)
    g.save()
    const hot = '#ff1267',
      yellow = '#eeff13',
      black = '#0d091c'
    const size = Math.min(ui * 1.05, W / 505, H / 470, 1.18)
    const detail = st.capture
      ? fitLabel(trackLabel(t.cal.data).toUpperCase(), 22)
      : st.recordTime
        ? TODAYS_RECORD.toUpperCase() + '  ' + time(st.recordTime)
        : timeLabel
    g.translate(W - m - 194 * size, m + 50 + 21 * size)
    g.scale(size, size)
    g.rotate(-0.07)
    g.transform(1, 0, -0.14, 1, 0, 0)
    this.tag(185, 55, black)
    this.tag(192, 32, hot)
    g.save()
    g.translate(20, 16)
    g.strokeStyle = black
    g.lineWidth = 3
    g.beginPath()
    g.arc(0, 1, 9, 0, Math.PI * 2)
    g.moveTo(-4, -11)
    g.lineTo(4, -11)
    g.moveTo(0, 2)
    g.lineTo(4, -4)
    g.stroke()
    g.restore()
    const watch = time(ms)
    this.text(watch, 105, 18, 29, black, 'center', cond, 400, 143)
    this.text(watch, 107, 16, 29, light, 'center', cond, 400, 143)
    this.text(detail, 88, 45, 12, yellow, 'center', mono, 700, 165)
    this.plate(-5, 55, 181 * clamp(st.practice?.progress ?? c.s / t.length), 3, blue)
    g.restore()
    if (field.length) {
      const player = {
        name: st.friend
          ? colorFor(st.friend.seat).toUpperCase() + ' · YOU'
          : st.view === 'watch'
            ? 'REPLAY'
            : 'YOU',
        delta: 0,
        color: yellow,
        s: c.s,
      }
      const rows = [player, ...field].sort((a, b) =>
        this.world.pack.length || st.friend ? b.s - a.s || a.delta - b.delta : a.delta - b.delta,
      )
      const rank = rows.indexOf(player) + 1
      g.save()
      g.translate(m + 10 * size, m + 10 * size)
      g.scale(size, size)
      g.rotate(-0.05)
      g.transform(1, 0, -0.12, 1, 0, 0)
      this.tag(140, 54, black)
      this.text('0' + rank, 38, 31, 51, hot, 'center', cond, 400)
      this.text('0' + rank, 40, 28, 51, light, 'center', cond, 400)
      this.text('/ 0' + rows.length, 99, 31, 30, light, 'center', cond, 400)
      g.save()
      g.translate(11, -3)
      g.rotate(-0.09)
      g.strokeStyle = yellow
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(12, -3)
      g.lineTo(5, -11)
      g.lineTo(15, -5)
      g.lineTo(21, -16)
      g.lineTo(25, -6)
      g.lineTo(36, -13)
      g.lineTo(34, -4)
      g.closePath()
      g.fillStyle = black
      g.fill()
      g.stroke()
      g.restore()
      if (!short) {
        const visible = rows.length <= 5 ? rows.length : 4
        rows.forEach((row, i) => {
          const start = Math.max(0, Math.min(rank - 2, rows.length - visible))
          if (i < start || i >= start + visible) return
          const y = 65 + 22 * (i - start),
            me = row === player,
            fg = me ? black : light
          this.plate(0, y, 183, 19, me ? yellow : '#0d091cdf')
          this.text(String(i + 1), 13, y + 10, 13, me ? black : row.color, 'center', cond, 400)
          this.text(fitLabel(row.name.toUpperCase(), 13), 29, y + 10, 13, fg, 'left', cond, 400, 82)
          this.text(me ? '--' : gap(row.delta), 174, y + 10, 12, fg, 'right', mono, 700, 60)
        })
      }
      g.restore()
    }
    const end = st.practice?.exit ?? t.length
    const corner = t.turns.find((a) => a.s > c.s - 18 && a.s < end),
      left = end - c.s
    this.turnBox = undefined
    if (st.mirror) {
      const { x, y, w, h } = st.mirror
      g.save()
      g.translate(x, y)
      g.lineJoin = 'round'
      g.beginPath()
      for (const [u, v] of aperture) g.lineTo(w * u, h * v)
      g.closePath()
      g.save()
      g.clip()
      g.clearRect(0, 0, w, h)
      const tint = g.createLinearGradient(0, 0, 0, h)
      tint.addColorStop(0, '#06061eb0')
      tint.addColorStop(0.32, '#67caff0a')
      tint.addColorStop(0.68, '#15143100')
      tint.addColorStop(1, '#070520ad')
      g.fillStyle = tint
      g.fillRect(0, 0, w, h)
      g.restore()
      const rim = g.createLinearGradient(0, 0, 0, h)
      rim.addColorStop(0, '#d2d6ed')
      rim.addColorStop(0.25, '#46415c')
      rim.addColorStop(0.87, '#252137')
      rim.addColorStop(1, '#767592')
      g.strokeStyle = '#080618'
      g.lineWidth = 10
      g.stroke()
      g.strokeStyle = rim
      g.lineWidth = 5
      g.stroke()
      g.strokeStyle = '#100e20'
      g.lineWidth = 2
      g.stroke()
      g.lineWidth = 2.5
      for (const side of [-1, 1]) {
        g.save()
        if (side > 0) {
          g.translate(w, 0)
          g.scale(-1, 1)
        }
        g.beginPath()
        g.moveTo(0.016 * w, 0.47 * h)
        g.lineTo(0.037 * w, 0.77 * h)
        g.lineTo(0.061 * w, 0.91 * h)
        g.lineTo(0.1 * w, 0.96 * h)
        g.lineTo(0.18 * w, 0.96 * h)
        g.strokeStyle = '#33eeff'
        g.stroke()
        g.restore()
      }
      g.fillStyle = '#ff226b'
      g.fillRect(0.478 * w, h - 1, 0.044 * w, 2)
      g.restore()
    } else if (left > 5) {
      const finish = (left < 240 || !!st.practice) && !corner
      const d = corner ? corner.s - c.s : left
      // Give the driver a little less than half a second to respond.
      // The arrow stays put, even as the sign switches to a target speed.
      const braking =
        st.view === 'race' &&
        !st.capture &&
        t.cal.data.generator !== 1 &&
        corner &&
        d > 4 &&
        c.v > corner.speed + 1.8 &&
        brakeMargin(c, corner, 0.46) > 0
      const watchTight = st.view === 'watch' && W < 390
      const scale = portrait ? (watchTight ? 0.73 : 0.78) : ui
      const anchor = new Vector3()
        .copy(offset(t.at(c.s + clamp(d, 32, 95)), 0, 3.4))
        .project(this.world.camera)
      const sx = W * (0.5 + 0.31 * Math.tanh(anchor.x)),
        sy = H * clamp(0.5 - anchor.y * 0.5 - 0.072, 0.27, 0.44)
      const visible = braking || finish ? 1 : smooth(320, 145, d) * smooth(-18, 0, d)
      if (visible > 0.1) this.turnBox = [sx - 28 * scale, sy - 24 * scale, 56 * scale, 72 * scale]
      g.save()
      g.translate(sx, sy)
      g.scale(scale, scale)
      g.globalAlpha *= visible
      const mint = braking ? '#ff684d' : '#67ffdd',
        ink = '#08212c'
      g.shadowColor = '#0d102d88'
      g.shadowBlur = 6
      g.beginPath()
      g.arc(0, 0, 21, 0, 2 * Math.PI)
      g.fillStyle = mint
      g.fill()
      g.shadowBlur = 0
      g.strokeStyle = ink
      g.lineWidth = 1.5
      g.stroke()
      g.beginPath()
      g.arc(0, 0, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(1 - d / 250))
      g.strokeStyle = mint
      g.lineWidth = 2
      g.stroke()
      if (finish) this.text('FIN', 0, 0, 14, ink, 'center', cond, 400)
      else {
        g.save()
        g.scale((corner?.k ?? 0) < 0 ? -1 : 1, 1)
        g.strokeStyle = ink
        g.lineWidth = 3.8
        g.beginPath()
        g.moveTo(-7, 12)
        g.quadraticCurveTo(-8, -1, 5, -8)
        g.stroke()
        g.beginPath()
        g.moveTo(11, -13)
        g.lineTo(7, -1)
        g.lineTo(-2, -10)
        g.closePath()
        g.fillStyle = ink
        g.fill()
        g.restore()
      }
      this.plate(-26, 26, 52, 18, mint)
      this.text(d > 5 ? Math.round(d / 5) * 5 + ' m' : 'NOW', 0, 35, 14, ink, 'center', cond, 400, 46)
      g.restore()
      if (corner && c.v > 19 && corner.start - c.s < Math.max(85, c.v * 2.2) && !st.capture) {
        const eta = Math.max(0, (Math.max(corner.start, corner.s - c.v * 0.66) - c.s) / c.v - 0.12)
        const ready = c.charge >= BOOST_CHARGE
        const go = eta < 0.17 && d > 0
        const col = braking ? '#ff8159' : ready || go ? acid : blue
        const msg = braking
          ? 'BRAKE'
          : ready
            ? 'RELEASE'
            : c.charge
              ? 'HOLD'
              : go
                ? 'DRIFT'
                : d < 0
                  ? 'EXIT'
                  : 'DRIFT IN'
        g.save()
        g.translate(W - m - 44 * scale, H * 0.32)
        g.scale(scale, scale)
        this.plate(-42, -18, 84, 41, '#0f0a24e8')
        this.text(msg, 0, -7, 12, col, 'center', mono, 700)
        this.text(
          braking
            ? Math.round(corner.speed * 3.6) + ' km/h'
            : ready || go
              ? 'NOW'
              : c.charge
                ? Math.round((c.charge / BOOST_CHARGE) * 100) + '%'
                : d < 0
                  ? '→'
                  : eta.toFixed(1) + 's',
          0,
          10,
          17,
          light,
          'center',
          cond,
          400,
          70,
        )
        this.plate(-43, 23, 84 * clamp(1 - eta / 2), 3, col)
        g.restore()
      }
    }
    const watching = st.view === 'watch' && !st.capture
    const touch = st.touch && !watching && !st.capture
    const base = H - (touch ? (short ? 90 : 121) : watching && W < 1000 ? 75 : 0) - Math.min(m, 26)
    const radius = Math.min(116, H * 0.137, W * 0.151, base * 0.22)
    const right = W - m - radius
    this.mapBox = [right - radius - 4, base - radius * 2 - 4, 2 * radius + 8, 2 * radius + 8]
    g.save()
    g.translate(right, base - radius)
    radar(g, t, c, field, radius)
    g.restore()
    const dial = Math.min(1.38, Math.max(0.63, W / 815), H / 645)
    g.save()
    g.translate(m + 94 * dial, base - 88 * dial)
    g.scale(dial, dial)
    this.cluster(st)
    g.restore()
    if (!st.practice?.countdown && !st.mirror && c.ticks >= 85) this.landmark(st, c, t, portrait)
    g.restore()
  }
  cluster(st: Status) {
    const g = this.ctx,
      c = st.car
    const charged = c.charge >= BOOST_CHARGE,
      rev = inReverse(c)
    const color = c.hit ? '#ff623e' : c.nitroActive ? '#44eeff' : charged || c.boost ? acid : '#ff3864'
    const dark = '#0d0b20',
      a = 2.44,
      sweep = 4.52
    const speed = Math.abs(c.v) * 3.6
    const n = gear(c.v),
      low = boundaries[n - 1],
      base = n === 1 ? 0 : 0.48
    const rpm = rev ? clamp(speed / 42) : clamp(base + ((1 - base) * (speed - low)) / (boundaries[n] - low))
    const arc = (radius: number, from: number, to: number, width: number, col: string) => {
      g.beginPath()
      g.arc(0, 0, radius, from, to)
      g.strokeStyle = col
      g.lineWidth = width
      g.stroke()
    }
    g.beginPath()
    g.arc(0, 0, 82, 0, Math.PI * 2)
    g.fillStyle = '#0b0a20ef'
    g.fill()
    arc(83, a, a + sweep, 3, '#fcf4db')
    arc(98, a + 0.48, a + 1.64, 3, '#f6ff03')
    arc(99, a + 2.45, a + 3.33, 2, '#56f9ff')
    for (let j = 0; j < 30; j++) {
      const ang = a + 0.4 + j * 0.127
      const rad = 99 + ((j * 7) % 14)
      g.fillStyle = j % 3 ? '#fc1678' : '#51f5ff'
      g.fillRect(Math.cos(ang) * rad, Math.sin(ang) * rad, 1 + (j % 3), 1 + (j % 3))
    }
    g.save()
    g.translate(-65, 52)
    g.rotate(-0.12)
    this.tag(198, 32, '#ff166a')
    g.restore()
    g.save()
    g.shadowBlur = 9
    g.shadowColor = color
    arc(88, a, a + sweep * rpm, 4, color)
    g.restore()
    for (let i = 0; i < 16; i++)
      arc(
        94,
        a + sweep * 0.75 + i * 0.07,
        a + sweep * 0.75 + i * 0.07 + 0.045,
        4 + i * 0.27,
        rpm > 0.75 + i / 64 ? color : '#4a3557',
      )
    this.text('RPM ×1000', 0, -34, 8, light, 'center', mono, 600)
    for (let i = 0; i < 48; i++) {
      const angle = a + (sweep * i) / 48
      const active = i < rpm * 48
      arc(
        74,
        angle,
        angle + 0.068,
        i % 6 === 0 ? 15 : 10,
        active ? (i >= 38 ? color : i > 26 ? '#ff257d' : '#ff72ad') : '#552044',
      )
      if (i % 6 === 0)
        this.text(String(i / 6), Math.cos(angle) * 58, Math.sin(angle) * 58, 10, light, 'center', mono, 600)
    }
    const needle = a + rpm * sweep
    g.save()
    g.rotate(needle)
    g.beginPath()
    g.moveTo(43, -4)
    g.lineTo(91, 0)
    g.lineTo(43, 4)
    g.fillStyle = color
    g.fill()
    g.restore()
    g.save()
    g.transform(1, 0, -0.12, 1, 0, 0)
    this.text(String(Math.round(speed)).padStart(3, '0'), -4, 4, 49, '#ff166a', 'center', cond, 400, 94)
    this.text(String(Math.round(speed)).padStart(3, '0'), -2, 2, 49, light, 'center', cond, 400, 94)
    g.restore()
    this.text('KM/H', 0, 34, 11, blue, 'center', mono, 600)
    this.plate(56, -19, 44, 39, color)
    this.text(rev ? 'R' : String(gear(c.v)), 78, 2, 29, dark, 'center', cond, 400)
    const filling = clamp(c.charge / BOOST_CHARGE),
      active = c.nitroActive
    const timing = perfectWindow(c),
      gold = '#ffda26'
    const tint = c.perfect ? gold : filling ? acid : blue
    const seconds = (c.ticks - c.firedAt) / HZ
    const remaining = c.perfect
      ? clamp(c.boost / BOOST_DURATION / (1 - (c.perfectAt - c.firedAt) / HZ / c.burnSeconds))
      : clamp(c.boost / BOOST_DURATION)
    const pulse = st.reduced
      ? 0
      : Math.max(filling * 0.45, active ? smooth(0.52, 0, seconds) : 0, smooth(55, 0, c.ticks - c.refundAt))
    g.save()
    g.translate(-30, 52 - pulse * 4)
    g.rotate(-0.048)
    g.transform(1, 0, -0.21, 1, 0, 0)
    this.tag(178, 39, dark)
    this.plate(-14, 37, 184, 2, tint)
    this.plate(153, 33, 43, 3, '#ff1367')
    this.text(c.perfect ? 'PERFECT NITRO' : 'NITRO', 4, 9, 15, timing ? gold : light, 'left', cond, 400)
    this.text(
      active
        ? (remaining * (c.burnSeconds - (c.perfect ? (c.perfectAt - c.firedAt) / HZ : 0))).toFixed(1) + 's'
        : '× ' + c.stock,
      164,
      9,
      14,
      tint,
      'right',
      cond,
      400,
    )
    // One segmented rail. A successful second tap stretches the remaining shot over its full width.
    const level = active ? remaining : clamp((c.stock + c.reserve) / TANK)
    g.shadowColor = tint
    for (let i = 0; i < 15; i++) {
      const x = i * 10.6 + Math.floor(i / 5) * 4
      this.plate(x, 20, 10, 13, '#403456')
      const k = clamp(level * 15 - i)
      if (k) {
        g.shadowBlur = 3 + 6 * pulse
        this.plate(x, 20, k * 10, 13, !active && i < (c.stock + c.reserve) * 5 ? blue : tint)
        g.shadowBlur = 0
        this.plate(x, 21, k * 10, 2, '#ffffff90')
      }
    }
    if (active && !c.rehit && seconds <= PERFECT_CLOSE) {
      this.plate(
        166 * (1 - PERFECT_CLOSE / c.burnSeconds),
        18,
        (166 * (PERFECT_CLOSE - PERFECT_OPEN)) / c.burnSeconds,
        17,
        gold,
      )
      this.plate(165 * remaining, 16, 3, 20, light)
    }
    g.restore()
    g.save()
    g.translate(-62, 66)
    g.rotate(0.29)
    g.scale(1 + 0.1 * pulse, 1 + 0.1 * pulse)
    const phase = st.reduced ? 0 : (c.ticks / HZ) * (active ? 5 : 1.7)
    const chrome = g.createLinearGradient(-12, 0, 12, 0)
    for (const [x, col] of [
      [0, dark],
      [0.17, tint],
      [0.31, light],
      [0.48, tint],
      [0.85, '#332c64'],
      [1, light],
    ] as const)
      chrome.addColorStop(x, col)
    g.fillStyle = chrome
    g.fillRect(-5, -25, 10, 8)
    g.fillRect(-9, -27, 18, 4)
    g.fillStyle = '#ff1658'
    g.fillRect(-6, -29, 12, 3)
    g.fillStyle = chrome
    g.fillRect(5, -24, 7, 3)
    g.beginPath()
    g.roundRect(-12, -20, 24, 42, 8)
    g.lineWidth = 2
    g.strokeStyle = dark
    g.stroke()
    g.fill()
    g.clip()
    g.fillStyle = dark
    g.fillRect(-12, -12, 24, 26)
    for (let i = 0; i < 3; i++) {
      const angle = phase + (i * Math.PI * 2) / 3
      if (Math.cos(angle) <= 0) continue
      g.save()
      g.translate(12 * Math.sin(angle), 0)
      g.scale(Math.cos(angle), 1)
      this.text('ϟ', 0, -2, 17, tint, 'center', sans, 900)
      this.text('N₂O', 0, 9, 6, light, 'center', mono, 800)
      g.restore()
    }
    for (const y of [-16, 15]) {
      g.fillStyle = dark
      g.fillRect(-12, y, 24, 3)
      g.fillStyle = tint
      for (let i = 0; i < 6; i++) this.plate(i * 5 - 14 + ((phase * 2) % 5), y, 3, 2, tint)
    }
    g.fillStyle = '#ffffff66'
    g.fillRect(-9, -15, 1.5, 31)
    g.restore()
    const refund = (c.ticks - c.refundAt) / HZ
    if (refund < 1.65 || timing || rev) {
      g.save()
      g.translate(-64, -122)
      if (refund < 1.65) {
        g.globalAlpha *= smooth(1.65, 1.35, refund)
        g.rotate(-0.07)
        this.tag(164, 29, '#ff1768')
      }
      this.tag(157, 24, rev ? color : gold)
      this.text(
        refund < 1.65 ? 'PERFECT   +35%' : timing ? 'TAP AGAIN' : 'REVERSE',
        76,
        13,
        17,
        dark,
        'center',
        cond,
        400,
      )
      g.restore()
    }
  }
  plate(x: number, y: number, w: number, h: number, col: string) {
    const g = this.ctx,
      cut = Math.min(w * 0.28, h * 0.24)
    g.fillStyle = col
    g.beginPath()
    g.moveTo(x + cut, y)
    g.lineTo(x + w, y)
    g.lineTo(x + w - cut, y + h)
    g.lineTo(x, y + h)
    g.closePath()
    g.fill()
  }
  landmark(st: Status, c: Car, t: Course, portrait: boolean) {
    const g = this.ctx,
      cal = t.cal
    const range = (i: number, n: number) =>
      (cal.days[i].label + ' – ' + cal.days[i + n - 1].label).toUpperCase()
    const streak = cal.streak
    const events = [
      ...t.crossings.map((b) => ({
        s: b.s,
        name: b.length + ' DAYS OFF',
        info: range(b.first, b.length) + '   /   ' + Math.round(b.end - b.s) + ' M BRIDGE',
        color: blue,
      })),
      ...(streak?.length >= 3
        ? [
            {
              s: t.dayS(streak.start),
              name: streak.length + '-DAY STREAK',
              info: range(streak.start, streak.length) + '   /   ' + streak.length + ' ARCHES',
              color: acid,
            },
          ]
        : []),
      ...(cal.peak >= 0
        ? [
            {
              s: t.dayS(cal.peak),
              name: fmt(cal.max) + (cal.max === 1 ? ' CONTRIBUTION' : ' CONTRIBUTIONS'),
              info: cal.days[cal.peak].label.toUpperCase() + '   /   BUSIEST DAY',
              color: acid,
            },
          ]
        : []),
    ]
    const feature = events
      .filter((e) => c.s > e.s - 69 && c.s < e.s + 125)
      .sort((a, b) => Math.abs(c.s - a.s) - Math.abs(c.s - b.s))[0]
    // The top lane belongs to the next corner. Below it, only show the
    // highest priority story beat, even when several dates overlap.
    const earned = (c.ticks - c.earnedAt) / HZ
    const fired = (c.ticks - c.firedAt) / HZ
    const reward = earned < 1.12 && !c.hit
    const perfect = c.perfect && c.ticks - c.perfectAt < HZ * 0.8
    const burning = perfect || (fired < 0.8 && c.nitroActive)
    const current = t.dayAt(c.s)
    const day =
      cal.days
        .slice(Math.max(0, current.id - 8), current.id + 1)
        .find(
          (d) =>
            d.level === 4 &&
            d.id !== cal.peak &&
            d.n > 0 &&
            c.s >= t.dayS(d.id) &&
            c.s - t.dayS(d.id) < 78 &&
            cal.days.slice(Math.max(0, d.id - 6), d.id).every((prev) => prev.level !== 4),
        ) ?? current
    const marker = t.dayS(day.id)
    const high =
      day.level === 4 &&
      day.n > 0 &&
      day.id !== cal.peak &&
      c.s >= marker &&
      c.s - marker < 78 &&
      cal.days.slice(Math.max(0, day.id - 6), day.id).every((prev) => prev.level !== 4)
    const delta = feature ? c.s - feature.s : c.s - marker
    if (!reward && !burning && !feature && !high) return
    const title = reward
      ? c.bankReward
        ? 'DRIFT BANKED'
        : 'PERFECT EXIT'
      : burning
        ? perfect
          ? 'PERFECT NITRO'
          : 'NITRO'
        : (feature?.name ?? '+' + fmt(day.n) + ' CONTRIBUTIONS')
    const subtitle = reward
      ? c.stock === TANK && c.stockBefore === TANK
        ? 'TANK FULL'
        : 'NITRO +1'
      : burning
        ? 'FULL THROTTLE'
        : (feature?.info ?? day.label.toUpperCase())
    const color = reward ? acid : burning ? blue : (feature?.color ?? '#ffb073')
    const age = reward ? earned : perfect ? (c.ticks - c.perfectAt) / HZ : fired
    const k =
      reward || burning
        ? smooth(0, 0.085, age) * smooth(reward ? 1.12 : 0.8, reward ? 0.93 : 0.61, age)
        : feature
          ? smooth(-69, -46, delta) * smooth(125, 96, delta)
          : smooth(0, 9, delta) * smooth(78, 61, delta)
    const scale = Math.min(this.W / 495, this.H / 555, 1.18)
    g.save()
    g.translate(this.W * 0.5, Math.min(this.H * 0.18, (portrait ? 100 : 62) + 32 * scale))
    g.scale(scale, scale)
    g.globalAlpha *= k
    if (!st.reduced) {
      g.rotate(-0.043)
      g.scale(1 + 0.17 * (1 - k), 1)
    }
    // Split the number and headline into separate ink impressions.
    const match = /^([+0-9,.]+)[ -](.+)$/.exec(title)
    const punch = st.reduced ? 0 : 1 - k
    g.transform(1, 0, -0.14, 1, 0, 0)
    const span = match ? 157 : 112
    for (let i = 0; i < 12; i++) {
      const y = i * 4 - 32
      const x = span - 12 + ((i * 17) % 36)
      g.fillStyle = i === 10 ? '#ff2159' : '#100c23'
      g.beginPath()
      g.moveTo(-x, y)
      g.lineTo(x + 18, y - 3)
      g.lineTo(span - 16, y + 6)
      g.lineTo(-span + 9, y + 7)
      g.fill()
    }
    for (let i = 0; i < 3; i++) this.plate(span + 8 + i * 10, -27, 7, 30 - i * 6, i === 2 ? light : color)
    if (match) {
      g.save()
      g.translate(-85 - 34 * punch, -11)
      g.scale(1 + punch * 0.4, 1 + punch * 0.4)
      this.text(match[1], -3, 3, 62, '#ff285e', 'center', cond, 400, 122)
      this.text(match[1], 0, 0, 62, color, 'center', cond, 400, 122)
      g.restore()
      this.text(match[2], 64 + 18 * punch, -10, 32, light, 'center', cond, 400, 167)
    } else {
      this.text(title, -3, -4, 38, '#ff285e', 'center', cond, 400, 204)
      this.text(title, 0, -7, 38, color, 'center', cond, 400, 204)
    }
    this.plate(-122, 17, 244, 19, color)
    this.text(subtitle, 0, 27, 11, '#100c23', 'center', mono, 700, 226)
    g.restore()
  }
  private bindings(st: Status) {
    const { ctx: g, W, H } = this
    const sets: [string[], string][] = st.gamepad
      ? [
          [['RT'], 'Throttle'],
          [['LT'], 'Brake'],
          [['A'], 'Drift'],
          [['RB'], 'Nitro'],
        ]
      : [
          [st.autogas ? [] : ['W'], st.autogas ? 'Auto gas' : 'Throttle'],
          [['A', 'D'], 'Steer'],
          [['S'], 'Brake'],
          [['Shift'], 'Drift'],
          [['Space'], 'Nitro'],
        ]
    const small = W < 560
    const key = (s: string) => (s.length >= 5 ? 53 : s.length === 1 ? 29 : 34)
    const size = small ? 14 : 15
    const pad = small ? 11 : 18
    const space = small ? 13 : 26
    const gap = small ? 6 : 10
    g.save()
    g.font = '540 ' + size + 'px ' + sans
    const widths = sets.map(
      ([keys, action]) =>
        Math.ceil(g.measureText(action).width) +
        keys.reduce((s, k) => s + key(k) + 4, 0) +
        (keys.length ? gap - 4 : 0),
    )
    const w = widths.reduce((a, b) => a + b) + (sets.length - 1) * space + 2 * pad
    const scale = Math.min((W - 20) / w, clamp(H / 750, 0.81, 1.15))
    g.translate(Math.round((W - w * scale) / 2), Math.round(clamp(H * 0.025, 9, 30)))
    g.scale(scale, scale)
    rounded(g, 0, 0, w, 53, 12, 'rgba(9,20,18,.91)')
    let left = pad
    for (const [i, [keys, action]] of sets.entries()) {
      let x = left
      for (const k of keys) {
        const pressed = st.pressed?.(k)
        const width = key(k)
        const y = pressed ? 14 : 11
        rounded(g, x, 14, width, 28, 6, pressed ? '#90b83d' : '#a6afa9')
        rounded(g, x, y, width, 28, 6, pressed ? acid : '#fcfcf9')
        this.text(k, x + width / 2, y + 14.5, k.length > 1 ? 14 : 16, '#101b17', 'center', sans, 665)
        x += width + 4
      }
      this.text(action, left + widths[i], 26.5, size, '#fcfcf9', 'right', sans, 540)
      left += widths[i] + space
    }
    g.restore()
  }
  draw(st: Status) {
    const { ctx: g, world, W, H } = this,
      t = world.track,
      c = st.car
    g.clearRect(0, 0, W, H)
    g.save()
    const race = st.view === 'race' || st.view === 'watch'
    const intro = st.intro,
      out = st.outro
    if (
      race &&
      !c.respawnAt &&
      c.ticks - c.scoredAt > 48 &&
      !st.reduced &&
      world.showEffects &&
      world.art !== 'Original'
    )
      drawInk(g, world, st, W, H)
    const cover = race && !out && intro < 0.46 ? st.origin : undefined
    // Fade the grid and labels onto the page. A translucent wash over
    // the whole frame also tints the empty space during compositing.
    const surface = world.renderer.domElement
    if (cover || surface.style.opacity) {
      const reveal = cover ? smooth(0.06, 0.32, intro) : 1
      surface.style.opacity = reveal < 1 ? String(reveal) : ''
      g.globalAlpha = reveal
    }
    const top = H * 0.223,
      sm = W < 650
    const sz = Math.min(sm ? W * 0.124 : W * 0.075, H * 0.116)
    if (st.view === 'podium') {
      g.restore()
      return
    }
    if (!world.compact && (!race || intro < 1.73 || out > 2.88)) {
      g.save()
      if (out) g.globalAlpha *= smooth(2.88, 3.28, out)
      this.grid(st)
      if (race) {
        const yes = out > 0 && !st.loop
        if (yes) this.text(time(c.finish), W / 2, top, sz, ink, 'center', cond, 400, W * 0.82)
        else if (!cover)
          raceLogo(g, W * 0.5, top, Math.min(W * 0.78, sz * 4.91), st.reduced ? 1 : intro, ink, red)
        const km = meter(t.length).toUpperCase()
        const year = t.cal.data.origin === 'import' ? '365 DAYS' : '365 DAYS ON GITHUB'
        if (st.recordTime && st.badge && !yes) {
          this.text(st.badge, W * 0.5, H * 0.807, sm ? 11 : 14, ink, 'center', mono, 600, W * 0.89)
        }
        const note = yes
          ? 'FINISH   /   ' + km
          : st.loop
            ? year + '   →   ' + km
            : km + '    /    ' + t.cal.active + (t.cal.active === 1 ? ' TOWER' : ' TOWERS')
        this.text(
          note,
          W * 0.5,
          H * 0.74,
          st.loop ? (sm ? 15 : 21) : sm ? 12 : 16,
          ink,
          'center',
          mono,
          500,
          W * 0.93,
        )
      }
      g.restore()
    }
    if (race && !c.respawnAt && c.ticks - c.scoredAt > 148) this.line(st)
    // Reuse the same letterforms and match the first frame to the
    // measured SVG. This runs inside the normal calendar reveal.
    if (cover) {
      const k = 1 - Math.pow(1 - clamp(intro / 0.46), 3)
      g.globalAlpha = 1
      raceLogo(
        g,
        mix(cover.x + cover.width / 2, W * 0.5, k),
        mix(cover.y + cover.height / 2, top, k),
        mix(cover.width, Math.min(W * 0.78, sz * 4.91), k),
        st.reduced ? 1 : intro,
        ink,
        red,
      )
    }
    if (!st.friend?.hidden && race && intro >= GO && out < 0.45 && !(out && c.finish)) {
      g.globalAlpha = smooth(0.45, 0.15, out)
      if (!c.respawnAt && c.ticks - c.scoredAt > 62) this.timing(st)
      const portrait = W / H <= 1.1
      const mapBottom = 94
      if (st.practice?.countdown) {
        const p = st.practice,
          secs = p.countdown / HZ
        const y = portrait ? Math.max(H * 0.36, mapBottom + 50) : H * 0.34
        const w = Math.min(W - 32, 304)
        rounded(g, W / 2 - w / 2, y - 36, w, 72, 7, navy)
        this.text(String(Math.ceil(secs)), W / 2 - w / 2 + 31, y - 1, 46, acid, 'center', cond, 400)
        this.text(p.label.toUpperCase(), W / 2 - w / 2 + 60, y - 13, 12, light, 'left', mono, 500, w - 72)
        const throttle = st.gamepad ? 'RT' : st.touch || st.autogas ? 'AUTO' : 'HOLD W'
        this.text(
          throttle + '  /  BEAT ' + time(p.goal),
          W / 2 - w / 2 + 60,
          y + 11,
          13,
          acid,
          'left',
          mono,
          500,
          w - 72,
        )
        rounded(g, W / 2 - w / 2, y + 33, (w * secs) / (p.attempts === 1 ? 2 : 1), 3, 1, acid)
      } else if (c.ticks < 85 && (c.v > 1 || st.view === 'race')) {
        g.globalAlpha *= smooth(85, 38, c.ticks)
        g.shadowBlur = 15
        g.shadowColor = '#0d2c23'
        const size = portrait ? Math.min(65, H * 0.077) : Math.min(88, H * 0.1)
        const y = portrait ? Math.max(H * 0.341, mapBottom + size * 0.73 + 7) : H * 0.28
        this.plate(W / 2 - size * 0.88, y - size * 0.59, size * 1.76, size * 1.2, '#fc285e')
        this.plate(W / 2 - size * 0.8, y - size * 0.67, size * 1.66, size * 1.2, '#100d25')
        this.text('GO!', W / 2, y, size, acid, 'center', cond, 400)
      }
      if (
        !st.practice?.countdown &&
        c.ticks > 145 &&
        c.s <= 0 &&
        c.v === 0 &&
        !c.brakeHold &&
        st.view !== 'watch'
      ) {
        const y = portrait ? Math.max(mapBottom + 6, H * 0.37) : H * 0.37
        rounded(g, W * 0.5 - 99, y, 198, 38, 5, navy)
        this.text(st.gamepad ? 'HOLD RT OR W' : 'HOLD  W  OR  ↑', W * 0.5, y + 19, 14, acid, 'center')
      }
    } else if (race && intro >= 5.2 && !out && !st.capture) {
      g.globalAlpha = smooth(5.2, 5.7, intro)
      if (st.view !== 'watch' && (!st.touch || st.gamepad)) this.bindings(st)
      else {
        const line =
          st.view === 'watch'
            ? 'REPLAY'
            : W < 480
              ? 'AUTO GAS  /  TAP TO STEER'
              : 'AUTO THROTTLE   /   TAP TO STEER'
        const short = W < 480
        const w = Math.min(W - 24, line.length * (short ? 7.1 : 8.36) + 24)
        const x = W * 0.5
        const y = short ? Math.max(32, H * 0.032 + 21) : 31
        rounded(g, x - w / 2, y - 18, w, 36, 5, navy)
        this.text(line, x, y, short ? 11 : 13, light, 'center', mono, 500, w - 22)
      }
    }
    if (
      race &&
      intro >= GO &&
      !out &&
      (c.respawnAt || c.ticks - c.scoredAt < 148 || c.immuneUntil > c.ticks)
    ) {
      g.save()
      const down = !!c.respawnAt,
        back = c.immuneUntil > c.ticks
      const age = (c.ticks - (down ? c.wreckAt : back ? c.immuneUntil - HZ : c.scoredAt)) / HZ
      if (!st.reduced && !back && age < 0.69) {
        const fade = smooth(0.69, 0.12, age)
        g.fillStyle = down ? '#ff4321' : '#fff8bf'
        g.globalAlpha = 0.46 * smooth(0.095, 0, age)
        g.fillRect(0, 0, W, H)
        g.translate(W * 0.5, H * 0.55)
        for (let i = 0; i < 42; i++) {
          g.rotate(2.4)
          const r = Math.min(W, H) * (0.13 + age * (0.63 + (i % 7) * 0.15))
          g.globalAlpha = fade * 0.86
          g.fillStyle = ['#fff5d3', '#ff932d', '#ff4321'][i % 3]
          g.beginPath()
          g.moveTo(r, 0)
          g.lineTo(r + 12 + (i % 9) * 7, -3)
          g.lineTo(r + 8, 2 + (i % 4))
          g.fill()
        }
        g.restore()
        g.save()
      }
      const zoom = Math.min(W / 455, H / 610, 1.05) * (st.reduced ? 1 : 1 + 0.2 * smooth(0.21, 0, age))
      g.globalAlpha = 1
      g.translate(W / 2, H * (down ? 0.17 : 0.18))
      g.rotate(-0.058)
      g.scale(zoom, zoom)
      g.translate(-135, -30)
      this.tag(277, 60, '#10091e')
      this.tag(270, 52, down ? '#ff1961' : back ? blue : acid)
      this.text(
        down ? 'WRECKED' : back ? 'BACK IN' : 'KNOCKDOWN',
        134,
        27,
        42,
        '#11081a',
        'center',
        cond,
        400,
        246,
      )
      g.translate(37, 53)
      this.tag(192, 26, '#10091e')
      this.text(
        down
          ? 'RESPAWN   ' + ((c.respawnAt - c.ticks) / HZ).toFixed(1) + 's'
          : back
            ? 'PROTECTED'
            : '× ' + c.knockdowns,
        94,
        14,
        16,
        light,
        'center',
        mono,
        700,
      )
      if (down) this.plate(0, 27, 188 * clamp(age / 5), 3, blue)
      g.restore()
    }
    if (race && c.finish && out > 0.44 && out < 1.92 && !st.reduced) {
      g.save()
      const position = 1 + world.pack.filter((r) => r.car.finish && r.car.finish < c.finish).length
      const k = out - 0.44
      g.globalAlpha = smooth(0, 0.12, k) * smooth(1.92, 1.57, out)
      const scale = Math.min(W / 610, H / 720, 1.28)
      for (const sign of [-1, 1]) {
        g.save()
        g.translate(sign < 0 ? 0 : W, sign < 0 ? 0 : H)
        g.scale(sign * -smooth(0, 0.27, k) * smooth(1.92, 1.46, out), -sign)
        for (let i = 0; i < 26; i++) {
          g.fillStyle = ['#11081e', '#ff1563', '#fdff28', '#fef5ef'][i % 4]
          g.beginPath()
          g.moveTo(0, i * H * 0.037)
          g.lineTo(W * (0.04 + (0.22 * ((i * 13) % 17)) / 17), i * H * 0.032 - H * 0.08)
          g.lineTo(0, i * H * 0.037 + 8 + (i % 7))
          g.fill()
        }
        g.restore()
      }
      g.translate(W / 2, H * 0.18)
      g.rotate(-0.09)
      const z = scale * (1 + 0.36 * Math.exp(-9 * k) * Math.cos(17 * k))
      g.scale(z, z)
      g.translate(-196, -57)
      this.tag(408, 115, '#ff1267')
      this.tag(395, 108, '#0c0617')
      this.text('FINISH', 193, 56, 99, blue, 'center', cond, 400)
      this.text('FINISH', 199, 51, 99, light, 'center', cond, 400)
      g.translate(64, 108)
      this.tag(275, 36, acid)
      this.text(
        (world.pack.length ? 'P' + position + ' / ' + (world.pack.length + 1) + '    ' : '') +
          time(c.finish),
        137,
        19,
        23,
        '#12091c',
        'center',
        mono,
        900,
      )
      g.restore()
    }
    const hidden = st.friend?.hidden
    if (st.friend && race) {
      g.globalAlpha = 1
      const { seat, warning, waiting } = st.friend
      if (intro > 5.2 && intro < GO) {
        const p = offset(t.at(c.s), c.u, 1.87, -0.5)
        const anchor = new Vector3(p.x, p.y, p.z).project(world.camera)
        const x = clamp((W * (anchor.x + 1)) / 2, 48, W - 48),
          y = clamp((H * (1 - anchor.y)) / 2 - 10, 76, H - 45)
        g.globalAlpha = smooth(5.2, 5.62, intro)
        const colour = badgeColorFor(seat)
        rounded(g, x - 26, y - 14, 52, 28, 6, colour)
        g.beginPath()
        g.moveTo(x - 6, y + 13)
        g.lineTo(x, y + 20)
        g.lineTo(x + 6, y + 13)
        g.fillStyle = colour
        g.fill()
        this.text('YOU', x, y, 13, light, 'center', sans, 600)
      }
      if (st.friend.cover) {
        // Beyond the last trustworthy frame the road and the old order
        // can both be wrong. Only the disconnected seat sees this.
        const fade = st.friend.cover
        g.globalAlpha = fade
        g.fillStyle = '#091f1d'
        g.fillRect(0, 0, W, H)
        g.globalAlpha = smooth(0.24, 1, fade)
        const x = W / 2,
          y = H / 2
        rounded(g, x - 30, y - 58, 60, 28, 6, badgeColorFor(seat))
        this.text(colorFor(seat), x, y - 44, 15, light, 'center', sans, 600)
        this.text('Reconnecting…', x, y + 3, 24, paper, 'center', sans, 600)
        this.text('Your seat is reserved.', x, y + 34, 15, '#b6c5c1', 'center', sans, 500)
      } else if (warning || waiting) {
        g.globalAlpha = 1
        const text = warning || 'Finished. Waiting for other drivers…'
        const width = Math.min(W - 24, text.length * 8 + 32)
        const underMap = !hidden && intro >= GO && W / H <= 1.1 ? this.mapBox[1] + this.mapBox[3] + 22 : 0
        const y = Math.max(90, H * 0.25, underMap)
        rounded(g, (W - width) / 2, y, width, 32, 6, navy)
        this.text(text, W / 2, y + 16, 13, warning ? acid : light, 'center', sans, 600, width - 12)
      }
    }
    if (st.capture && race && intro > 1.65 && intro < GO) {
      const w = W < 800 ? 155 : 192
      rounded(g, 24, 24, w, 31, 4, navy)
      this.text(
        fitLabel(trackLabel(t.cal.data).toUpperCase(), W < 800 ? 22 : 29),
        24 + w / 2,
        40,
        13,
        light,
        'center',
        mono,
        500,
        w - 12,
      )
    }
    g.restore()
  }
}

let badges: HTMLImageElement[] | undefined
function raceLogo(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  t: number,
  ink: string,
  red: string,
) {
  badges ??= ['/crossover.png', '/nfs-unbound.png'].map((src) => {
    const img = new Image()
    img.src = src
    return img
  })
  const punch = Math.sin(Math.PI * smooth(0.24, 0.75, t))
  g.save()
  g.translate(x, y)
  g.scale(w * (1 + 0.055 * punch), w * (1 + 0.055 * punch))
  if (punch > 0) wordmark(g, -0.5 - 0.008 * punch, 0.006 * punch, 0.71 / 3.06, '#ff145c')
  wordmark(g, -0.5, 0, 0.71 / 3.06, ink, red)
  if (badges[0].naturalWidth) g.drawImage(badges[0], 0.2285, 0.00415, 0.0655, 0.043)
  if (badges[1].naturalWidth) g.drawImage(badges[1], 0.3075, -0.01085, 0.1925, 0.0705)
  if (t < 0.92) {
    g.globalAlpha *= smooth(0.04, 0.22, t) * smooth(0.92, 0.64, t)
    const tip = -0.55 + 1.15 * smooth(0.08, 0.72, t)
    g.fillStyle = '#00db12'
    g.beginPath()
    g.moveTo(-0.53, 0.104)
    g.lineTo(tip, 0.068)
    g.lineTo(tip - 0.095, 0.091)
    g.lineTo(tip - 0.032, 0.088)
    g.lineTo(-0.33, 0.111)
    g.fill()
    for (let i = 1; i <= 36; i++) {
      g.fillStyle = i % 3 ? '#00db12' : red
      g.beginPath()
      g.arc(
        tip + 0.063 * Math.cos(i * 13),
        0.074 + 0.065 * Math.sin(i * 7),
        0.001 + (i % 5) * 0.001,
        0,
        Math.PI * 2,
      )
      g.fill()
    }
  }
  g.restore()
}

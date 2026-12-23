import { Vector3 } from 'three'
import { rnd, smooth } from './calendar.ts'
import { offset } from './course.ts'
import { bodyYaw, BOOST_CHARGE, BOOST_DURATION, HZ } from './drive.ts'
import type { World } from './world.ts'
import type { Status } from './hud.ts'

const paper = '#fff8df',
  lime = '#d2ff36',
  cyan = '#28edff',
  pink = '#ff357c',
  dark = '#17132e'
const point = new Vector3()
// Screen-space brush shapes. Sample the simulation clock so rewinding a lap
// also rewinds every stroke, independent of the display refresh rate.
export function drawInk(g: CanvasRenderingContext2D, world: World, st: Status, w: number, h: number) {
  if (world.rearView) return
  if (st.outro) return
  drawPanels(g, world, st, w, h)

  const c = st.car,
    scale = Math.min(w, h),
    amount = world.art === 'Maximum' ? 1 : 0.54
  const t = c.ticks / HZ,
    frame = Math.floor(t * 30),
    intro = st.intro
  const exit = st.outro > 0 ? smooth(0.65, 0.05, st.outro) : 0
  const dive = smooth(3.18, 4.24, intro) * smooth(5.65, 4.4, intro)
  const rush = smooth(52, 85, c.v),
    push = smooth(3, 16, c.accel) * smooth(3, 24, c.v)
  const boost = smooth(0, 0.34, c.boost),
    kick = c.nitroActive
      ? smooth(0.44, 0, (c.ticks - c.firedAt) / HZ)
      : smooth(BOOST_DURATION - 0.32, BOOST_DURATION, c.boost)
  const rail = c.ticks - c.railAt < 4 && c.v > 2
  const bumpAge = c.ticks - c.bumpAt
  const hit = rail ? c.impact : c.respawnAt ? 0 : c.bumpPower * smooth(14, 0, bumpAge)
  const speed = st.outro ? exit : Math.max(dive, 0.63 * rush, 0.29 * push, boost)
  if (!speed && !hit && !c.charge && !rail) return
  g.save()
  function slash(x: number, y: number, dx: number, dy: number, width: number, color: string) {
    const norm = width / Math.max(0.1, Math.hypot(dx, dy)),
      a = -dy * norm,
      b = dx * norm
    g.fillStyle = color
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + 0.81 * dx + a, y + 0.81 * dy + b)
    g.lineTo(x + dx, y + dy)
    g.lineTo(x + 0.65 * dx - a * 0.48, y + 0.65 * dy - b * 0.48)
    g.lineTo(x + 0.72 * dx, y + 0.72 * dy)
    g.closePath()
    g.fill()
  }
  // Converge on the projected road ahead, leaving the driving line open.
  const road = world.track.at(c.s + 36)
  point.copy(offset(road, 0, 1)).project(world.camera)
  const vx = w * (0.5 + 0.23 * Math.tanh(point.x)),
    vy = h * (0.48 - 0.15 * Math.tanh(point.y))
  const clock = st.outro || (intro < 7.5 ? intro : t)
  const count = Math.ceil(62 * amount * speed)
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1
    const age = (rnd(i + 92) + clock * (1.35 + rnd(i + 88) * 1.9)) % 1
    const x = side < 0 ? 0 : w,
      y = h * rnd(704 + i)
    const depth = 0.68 + 0.45 * age,
      length = (0.09 + 0.32 * rnd(i + 33)) * speed
    g.globalAlpha = amount * speed * (0.24 + 0.63 * rnd(i + 48)) * Math.sin(Math.PI * age)
    slash(
      vx + (x - vx) * depth,
      vy + (y - vy) * depth,
      (x - vx) * length,
      (y - vy) * length,
      scale * (0.0014 + 0.009 * rnd(i + 17) ** 4),
      i % 5 === 0 ? dark : i % 3 === 0 ? (boost ? lime : cyan) : paper,
    )
  }
  function burst(x: number, y: number, power: number, radius: number, color: string, side = 0) {
    if (power <= 0) return
    g.globalAlpha = amount * power
    for (let i = 0; i < 23; i++) {
      const angle = side ? (side === 1 ? Math.PI : 0) + (rnd(i + 55) - 0.5) * 2.7 : i * 2.4
      const ax = Math.cos(angle),
        ay = Math.sin(angle)
      const start = radius * (0.13 + 0.23 * rnd(i + 2) + 0.28 * (1 - power))
      const len = radius * (0.18 + 0.64 * rnd(i + 30))
      slash(
        x + ax * start,
        y + ay * start,
        ax * len,
        ay * len,
        radius * (0.016 + 0.046 * rnd(i + 90)),
        i % 4 === 0 ? paper : i % 3 === 0 ? dark : color,
      )
    }
  }
  const fuel = c.perfect ? '#ffc832' : c.nitroActive ? cyan : lime
  if (c.nitroActive && boost) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 13; i++) {
        const phase = (i / 13 + t * 1.8) % 1
        const x = w * (0.5 + side * (0.31 + phase * 0.23)),
          y = h * (0.05 + 0.9 * rnd(i + 54))
        g.globalAlpha = amount * boost * phase
        slash(
          x,
          y,
          side * w * (0.07 + 0.17 * rnd(i + 98)),
          (y - vy) * 0.52,
          scale * (0.002 + 0.009 * rnd(i)),
          i % 3 ? cyan : pink,
        )
      }
    }
  }
  if (!world.chasing) {
    g.restore()
    return
  }
  if (boost && !st.outro) {
    // Project both edges of each torn ribbon through the live race lens.
    const p = world.track.at(c.s),
      angle = bodyYaw(c),
      co = Math.cos(angle),
      si = Math.sin(angle)
    for (const side of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        g.beginPath()
        for (const [z, breadth] of [
          [0, 0],
          [0.42, 1.6],
          [0.34, 0.2],
          [0.76, 1.55],
          [0.62, 0.15],
          [1, 0],
          [0.43, -1.8],
          [0.55, -0.26],
          [0.19, -1.42],
          [0.24, -0.2],
        ]) {
          const distance = z * (3.3 + kick * 0.72 - j * 0.28 + 0.16 * Math.sin(t * 18 + j))
          const rear = 1.72 + distance
          const across =
            side *
            (0.92 +
              distance * (0.29 + 0.038 * j) +
              breadth * (j === 3 ? 0.048 : 0.19) +
              0.06 * z * Math.sin(t * 16 + z * 4))
          point
            .copy(
              offset(
                p,
                c.u + across * co - rear * si,
                0.84 - distance * 0.115 + 0.014 * j + breadth * 0.058,
                -rear * co - across * si,
              ),
            )
            .project(world.camera)
          g.lineTo(((1 + point.x) * w) / 2, ((1 - point.y) * h) / 2)
        }
        g.closePath()
        g.globalAlpha = amount * boost
        g.fillStyle = [pink, fuel, fuel, paper][j]
        if (j < 2) {
          g.strokeStyle = dark
          g.lineWidth = 3
          g.stroke()
        }
        g.fill()
      }
    }
  }
  if (st.outro) burst(w * 0.5, h * 0.58, exit, scale * 0.43, lime)
  else if (intro >= 7.5) {
    const car = world.track.at(c.s)
    if (hit || rail) {
      const bump = bumpAge < 14 && !rail
      const side = bump ? Math.sign(c.bumpSide || 1) : Math.sign(c.u)
      point
        .copy(
          offset(
            car,
            bump ? c.u + c.bumpSide * 1.15 : side * 8.68,
            0.43,
            bump ? c.bumpEnd * 2.32 : c.contact,
          ),
        )
        .project(world.camera)
      if (point.z < 1) {
        const x = ((1 + point.x) * w) / 2,
          y = ((1 - point.y) * h) / 2
        g.save()
        g.globalAlpha = amount * Math.max(hit, rail ? 0.48 : 0)
        for (let i = 0; i < 32; i++) {
          const life = (rnd(i + 7) + t * (2 + rnd(i + 8) * 2)) % 1
          const dx = side * scale * (rnd(i) - 0.23) * 0.32,
            dy = scale * (0.24 - rnd(i + 45) * 0.38 + life * 0.14)
          slash(
            x + dx * life,
            y + dy * life,
            dx * 0.28,
            dy * 0.28,
            scale * (1 - life) * 0.006,
            i % 3 === 0 ? paper : i % 3 === 1 ? '#ffac1b' : '#ff492d',
          )
        }
        g.restore()
      }
      if (point.z < 1)
        burst(
          ((1 + point.x) * w) / 2,
          ((1 - point.y) * h) / 2,
          Math.max(hit, rail ? 0.32 : 0),
          scale * (0.06 + 0.27 * hit),
          '#ff631d',
          side,
        )
    }
    const slip = smooth(0.17, 0.79, Math.abs(c.slip))
    if (slip) {
      const angle = bodyYaw(c)
      for (const side of [-1, 1]) {
        point
          .copy(
            offset(
              car,
              c.u + side * 0.97 * Math.cos(angle) - 1.65 * Math.sin(angle),
              0.26,
              -1.65 * Math.cos(angle) - side * 0.97 * Math.sin(angle),
            ),
          )
          .project(world.camera)
        const x = (w * (1 + point.x)) / 2,
          y = (h * (1 - point.y)) / 2
        g.save()
        g.translate(x, y)
        g.rotate(-c.slip * 0.42)
        g.globalAlpha = slip * amount
        for (let n = 0; n < 3; n++) {
          const a = t * (n + 6) + 2 * n
          g.beginPath()
          g.ellipse(0, 0, scale * (0.014 + 0.004 * n), scale * (0.031 + 0.004 * n), 0, a, a + 4.4)
          g.strokeStyle = [cyan, paper, pink][n]
          g.lineWidth = scale * 0.0025
          g.stroke()
        }
        g.restore()
        for (let i = 0; i < 9; i++) {
          const a = (rnd(i + 9) + t * (1.7 + rnd(i))) % 1,
            b = rnd(27 + i)
          g.globalAlpha = slip * amount * Math.sin(a * Math.PI)
          slash(
            x + side * a * scale * 0.19,
            y + b * scale * 0.045 + a * a * scale * 0.075,
            side * scale * (0.045 + 0.12 * b),
            scale * (a - 0.28) * 0.15,
            scale * 0.008,
            c.charge >= BOOST_CHARGE ? lime : i % 2 ? pink : paper,
          )
        }
      }
    }
    const ready = c.charge >= BOOST_CHARGE
    for (const side of [-1, 1]) {
      point.copy(offset(car, c.u + side * 1.1, 0.58, -1.71)).project(world.camera)
      const x = (w * (1 + point.x)) / 2,
        y = (h * (1 - point.y)) / 2
      if (kick) burst(x, y, kick, scale * 0.34, lime, -side)
      if (c.charge) {
        const q = c.charge / BOOST_CHARGE
        g.save()
        g.translate(x, y)
        g.scale(side, 1)
        g.globalAlpha = amount * slip
        g.lineCap = 'round'
        for (let j = 0; j < 10; j++) {
          const a = -1.3 + j * 0.265
          g.beginPath()
          g.arc(0, 0, scale * 0.059, a, a + 0.188)
          g.strokeStyle = j / 10 < q ? (ready ? lime : cyan) : dark
          g.lineWidth = scale * (j / 10 < q ? 0.007 : 0.003)
          g.stroke()
        }
        g.restore()
      }
      if (!c.charge) continue
      g.globalAlpha = amount * (boost || Math.min(1, c.charge / BOOST_CHARGE))
      for (let i = 0; i < 3; i++) {
        const size = scale * (0.05 + 0.023 * rnd(frame + i)) * (boost ? 2.7 : 1)
        const xx = x + side * i * scale * 0.021,
          yy = y + scale * i * 0.014
        const color = i === 1 ? paper : ready || boost ? lime : i ? pink : cyan
        slash(xx, yy, side * size, boost ? size * 0.75 : -size * 0.54, scale * 0.009, color)
        slash(
          xx + side * size * 0.82,
          yy + (boost ? 0.6 : -0.44) * size,
          side * size * 0.46,
          -size * 0.05,
          scale * 0.004,
          color,
        )
      }
    }
  }
  g.restore()
}

// Timed to the director's crane shots. Only paint inside the frame during
// presentation, leaving the road and start signal unobstructed in play.
function drawPanels(g: CanvasRenderingContext2D, world: World, st: Status, w: number, h: number) {
  const finish = st.outro > 0
  const time = finish ? st.outro : st.intro - 1.58
  const duration = finish ? 2.53 : 2.46
  if (time <= 0 || time >= duration) return
  const enter = smooth(0.04, 0.46, time),
    leave = smooth(duration - 0.47, duration, time)
  const exposure = enter * (1 - leave)
  const track = world.track
  const size = Math.min(w / 820, h / 500, 1.8)
  const bar = Math.min(52, h * 0.058) * exposure
  g.save()
  g.fillStyle = dark
  g.fillRect(0, 0, w, bar)
  g.fillRect(0, h - bar, w, bar)
  function piece(x: number, y: number, width: number, height: number, col: string) {
    g.fillStyle = col
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + width, y)
    g.lineTo(x + width - height * 0.42, y + height)
    g.lineTo(x - height * 0.42, y + height)
    g.fill()
  }
  for (let i = 0; i < 2; i++) {
    g.save()
    if (i) {
      g.translate(w, h)
      g.rotate(Math.PI)
    }
    g.scale(size, size)
    for (let j = 0; j < 5; j++)
      piece(20 + j * 18 - 142 * (1 - exposure), 0, 12, bar / size, [pink, pink, paper, cyan, cyan][j])
    g.restore()
  }
  g.translate(w * 0.062 - 420 * size * (1 - exposure), h * 0.76)
  g.scale(size, size)
  g.rotate(-0.065)
  const label = finish ? 'FINISH' : 'CITY SPRINT'
  const meta = finish
    ? track.cal.active + ' ACTIVE DAYS'
    : (track.length / 1000).toFixed(2) + ' KM   /   ' + track.turns.length + ' TURNS'
  g.font = 'italic 64px Anton, Impact, sans-serif'
  const length = g.measureText(label).width + 44
  piece(-4, -40, length + 31, 76, pink)
  piece(2, -50, length + 36, 78, dark)
  piece(length + 44, -50, 9, 64, cyan)
  piece(length + 61, -50, 5, 40, paper)
  g.textAlign = 'left'
  g.textBaseline = 'middle'
  g.fillStyle = cyan
  g.fillText(label, 7, -6)
  g.fillStyle = paper
  g.fillText(label, 10, -9)
  g.font = 'bold 16px "IBM Plex Mono",monospace'
  piece(12, 22, g.measureText(meta).width + 33, 31, lime)
  g.fillStyle = dark
  g.fillText(meta, 21, 38)
  g.restore()
}

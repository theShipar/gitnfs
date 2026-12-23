import { clamp } from './calendar.ts'
import type { Course } from './course.ts'
import { bodyYaw, railLimit, start, pilot, tick, HZ, perfectWindow, type Car } from './drive.ts'

const colors = ['#00edff', '#ff3578', '#ff951a', '#93ff35', '#ab78ff', '#fff9df', '#148aff']
const names = ['K. RAY', 'M. SILVA', 'J. PARK', 'V. SOL', 'D. CHEN', 'E. VALE', 'R. FOX']
export function grid() {
  return names.map((name, i) => {
    const lane = (i % 2 ? 1 : -1) * 3.3
    return {
      history: [] as Car[],
      name,
      color: colors[i],
      lane,
      car: { ...start(), s: 7 + Math.floor(i / 2) * 8, u: lane },
      delta: 0,
      s: 7 + Math.floor(i / 2) * 8,
      u: lane,
    }
  })
}
export type Pack = ReturnType<typeof grid>
export function racePack(pack: Pack, t: Course, player: Car, knockdowns = true, modern = true) {
  const traffic = [player, ...pack.map((r) => r.car)]
  for (const [i, r] of pack.entries()) {
    const c = r.car
    if (c.finish) continue
    const ahead = c.s - player.s
    const target =
      [45, 50, 54, 62, 69, 75, 80][i] +
      4 * Math.sin((c.ticks / HZ) * 0.71 + i * 2) +
      clamp(-ahead * 0.23, -29, 23)
    // Choose an unoccupied passing line, retaining the current lane between decisions.
    if ((c.ticks + i * 3) % 24 === 0) {
      let best = Infinity
      for (const lane of [-5, -1.65, 1.65, 5]) {
        let cost = Math.abs(lane - r.lane) * 0.53 + Math.abs(lane - t.at(c.s + 26).k * 210) * 0.25
        for (const other of traffic) {
          if (other === c || other.finish || other.respawnAt) continue
          const d = other.s - c.s
          if (d < -9 || d > 36) continue
          if (Math.abs(lane - other.u) < 2.9) cost += (36 - Math.abs(d)) * (other.v < target ? 1 : 0.45)
        }
        if (cost < best) {
          best = cost
          r.lane = lane
        }
      }
    }
    const cmd = pilot(c, t)
    const p = t.at(c.s + c.v * 0.14)
    cmd.turn = clamp(((r.lane - c.u) * 6 - 1.3 * c.side + p.k * c.v * c.v + p.bank * 14) / 44, -1, 1)
    cmd.drift = Math.abs(p.k) > 0.003 && c.v > 37 && cmd.turn * p.k > 0
    const blocked = traffic.some(
      (o) =>
        o !== c &&
        !o.finish &&
        !o.respawnAt &&
        o.s > c.s &&
        o.s - c.s < 7 + Math.max(0, c.v - o.v) * 0.48 &&
        Math.abs(c.u - o.u) < 2.75,
    )
    // A committed boost can run through a slower opponent on the straight.
    const attack =
      modern &&
      c.nitroActive &&
      Math.abs(p.k) < 0.003 &&
      !cmd.drift &&
      traffic.some(
        (o) =>
          o !== c &&
          !o.finish &&
          !o.respawnAt &&
          o.ticks >= o.immuneUntil &&
          o.s > c.s &&
          o.s - c.s < 18 &&
          Math.abs(c.u - o.u) < 1.85 &&
          c.v - o.v > 5,
      )
    cmd.brake = (blocked && !attack) || cmd.brake || c.v > target + 5
    cmd.gas = !cmd.brake && c.v < target + 1
    cmd.nitro =
      cmd.gas &&
      !cmd.drift &&
      (perfectWindow(c)
        ? i % 3 !== 1
        : !c.nitroActive &&
          c.ticks > 15 + [4, 2, 5, 1, 3, 0, 0][i] * 48 &&
          Math.abs(p.k) < 0.003 &&
          ahead < 40)
    tick(c, t, cmd, knockdowns ? 13 : 12)
  }
  for (let pass = 0; pass < 3; pass++)
    for (let i = 0; i < traffic.length; i++)
      for (let j = i + 1; j < traffic.length; j++)
        contact(traffic[i], traffic[j], t.length, knockdowns, modern)
  for (const r of pack) {
    r.s = r.car.s
    r.u = r.car.u
    r.history[r.car.ticks % 96] = { ...r.car }
  }
  for (const r of pack)
    r.delta = r.car.finish
      ? r.car.finish - (player.finish || (player.ticks * 1000) / HZ)
      : (1000 * (player.s - r.s)) / Math.max(18, (player.v + r.car.v) * 0.5)
}

// Separating axes of both oriented chassis in the road's tangent plane.
// Equal masses, low restitution and a capped tangential friction impulse.
export function contact(a: Car, b: Car, length: number, knockdowns = true, modern = true) {
  const x = b.s - a.s,
    y = b.u - a.u
  if (a.respawnAt || b.respawnAt || a.ticks < a.immuneUntil || b.ticks < b.immuneUntil) return
  if (a.finish || b.finish || Math.abs(x) > 5.7 || Math.abs(y) > 5.7) return
  const axis = (c: Car) => {
    const h = bodyYaw(c)
    return [Math.cos(h), Math.sin(h)]
  }
  const [p, q] = axis(a),
    [r, s] = axis(b)
  let depth = Infinity,
    nx = 0,
    ny = 0
  for (const [u, v] of [
    [p, q],
    [-q, p],
    [r, s],
    [-s, r],
  ]) {
    const d = x * u + y * v
    const overlap =
      2.36 * (Math.abs(p * u + q * v) + Math.abs(r * u + s * v)) +
      1.08 * (Math.abs(q * u - p * v) + Math.abs(s * u - r * v)) -
      Math.abs(d)
    if (overlap <= 0) return
    if (overlap < depth) {
      depth = overlap
      nx = u * (d < 0 ? -1 : 1)
      ny = v * (d < 0 ? -1 : 1)
    }
  }
  const dv = a.v - b.v,
    du = a.side - b.side
  const closing = Math.max(0, dv * nx + du * ny)
  if (knockdowns && closing > (modern ? 3.5 : 0.05) && (a.nitroActive || b.nitroActive)) {
    // Compare approach along the normal, never reward a boosted car being rear-ended.
    const intoA = a.v * nx + a.side * ny,
      intoB = -b.v * nx - b.side * ny
    const attacker = intoA >= intoB ? a : b,
      victim = attacker === a ? b : a
    if (attacker.nitroActive) {
      victim.wreckSpeed = Math.max(0, victim.v * 0.48 + attacker.v * 0.52)
      victim.wreckAt = victim.bumpAt = victim.ticks
      victim.respawnAt = victim.ticks + 5 * HZ
      victim.bumpSide = (attacker === a ? -1 : 1) * ny
      victim.bumpEnd = (attacker === a ? -1 : 1) * nx
      victim.hits++
      victim.bumpPower = modern ? clamp(closing / 28, 0.36, 1) : 1
      victim.v = victim.side = victim.slip = victim.boost = victim.charge = victim.hit = victim.impact = 0
      victim.nitroActive = victim.perfect = victim.onRail = false
      attacker.knockdowns++
      attacker.scoredAt = attacker.ticks
      attacker.v *= 0.965
      return
    }
  }
  const push = closing * 0.59,
    drag = clamp((du * nx - dv * ny) * 0.22, -push * 0.24, push * 0.24)
  function resolve(c: Car, k: number) {
    const limit = railLimit(bodyYaw(c))
    c.u = clamp(c.u + k * ny * depth * 0.49, -limit, limit)
    c.s = clamp(c.s + k * nx * depth * 0.49, -36, length - 0.001)
    c.v = clamp(c.v + k * (push * nx - drag * ny), -11.5, 94)
    c.side = clamp(c.side + k * (push * ny + drag * nx), -19, 19)
    if (closing < 1.25 || c.ticks - c.bumpAt < 19) return
    c.bumpPower = clamp(closing / 16, 0.13, 1)
    c.bumpAt = c.ticks
    c.bumpSide = -ny * k
    c.bumpEnd = -nx * k
    c.spin += clamp((ny * x - nx * y) * push * 0.035, -0.45, 0.45)
    c.impact = Math.max(c.impact, c.bumpPower)
    c.hit = Math.max(c.hit, 0.16 + 0.26 * c.bumpPower)
    c.hits++
    c.clean = 0
  }
  resolve(a, -1)
  resolve(b, 1)
}

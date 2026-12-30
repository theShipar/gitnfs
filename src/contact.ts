import { clamp, mix, smooth } from './calendar.ts'
import { intersect, reach } from './footprint.ts'
import { HALF, offset, type Course } from './course.ts'
import {
  knockdown,
  bodyYaw,
  crossLine,
  DT,
  GRID_BACK,
  HANDLING,
  HZ,
  railLimit,
  REVERSE_SPEED,
  start,
  tick,
  type Car,
  type Input,
} from './drive.ts'

const INERTIA = 3.05
export const GRID_SIDE = 1.92
export const GRID_ROW = 7.5
export const MAX_PLAYERS = 5
export type Seat = number
export type Two<T> = [T, T]
export type Touch = {
  tick: number
  s: number
  u: number
  strength: number
  side: number
  scrub: number
  a?: number
  b?: number
}
export type Match = { cars: Car[]; tick: number; touch: Touch | null; rub: number }

export function grid(round = 0, count = 2, active?: boolean[]): Match {
  const n = clamp(count, 2, MAX_PLAYERS)
  if (n === 2 && (!active || (active[0] && active[1]))) {
    const u = round % 2 ? GRID_SIDE : -GRID_SIDE
    return {
      cars: [
        { ...start(), u },
        { ...start(), u: -u },
      ],
      tick: 0,
      touch: null,
      rub: 0,
    }
  }
  const activeSeats: number[] = []
  for (let i = 0; i < n; i++) {
    if (!active || active[i]) activeSeats.push(i)
  }
  const slotOf = new Map<number, number>()
  const activeCount = activeSeats.length || 1
  for (let idx = 0; idx < activeSeats.length; idx++) {
    slotOf.set(activeSeats[idx], (idx + round) % activeCount)
  }
  const cars: Car[] = []
  for (let i = 0; i < n; i++) {
    const slot = slotOf.get(i)
    if (slot === undefined) {
      cars.push({ ...start(), s: GRID_BACK, u: 0 })
      continue
    }
    const row = Math.floor(slot / 2)
    const u = slot % 2 ? GRID_SIDE : -GRID_SIDE
    cars.push({ ...start(), s: -row * GRID_ROW, u })
  }
  return { cars, tick: 0, touch: null, rub: 0 }
}

type Pose = { s: number; u: number; yaw: number }
function body(track: Course, pose: Pose) {
  const p = track.at(pose.s)
  const a = p.yaw + pose.yaw
  const x = Math.cos(a),
    z = Math.sin(a)
  const pos = offset(p, pose.u)
  return {
    x,
    z,
    px: pos.x,
    pz: pos.z,
    fx: Math.cos(p.yaw),
    fz: Math.sin(p.yaw),
    scale: 1 / (1 - p.k * pose.u),
    s: pose.s,
    u: pose.u,
  }
}
type Body = ReturnType<typeof body>
const now = (c: Car): Pose => ({ s: c.s, u: c.u, yaw: bodyYaw(c) })

export function penetration(t: Course, a: Car, b: Car) {
  if (Math.abs(a.s - b.s) > 8) return 0
  return intersect(body(t, now(a)), body(t, now(b)))?.depth ?? 0
}

export function energy(c: Car) {
  return c.v * c.v + INERTIA * c.spin * c.spin
}
function velocity(c: Car, b: Body) {
  const long = Math.sign(c.v) * Math.sqrt(Math.max(0, c.v * c.v - c.side * c.side))
  return { x: b.fx * long - b.fz * c.side, z: b.fz * long + b.fx * c.side }
}
function setVelocity(c: Car, b: Body, x: number, z: number, spin: number, force: number) {
  // Change linear momentum now and let the tyre spring rotate the body
  // over the following ticks. Steering input never passes through a filter
  // belonging to the collision.
  const heading = bodyYaw(c)
  const forward = b.fx * x + b.fz * z
  const speed = Math.hypot(x, z)
  const capped = Math.min(forward < 0 ? REVERSE_SPEED : 87, speed)
  c.side = (b.fx * z - b.fz * x) * (capped / Math.max(0.00001, speed))
  const v = forward < 0 ? -capped : capped
  c.accel = clamp(c.accel + (v - c.v) * 6, -85, 72)
  c.v = v
  c.spin = clamp(spin, -3.2, 3.2)
  if (force > 0.16) {
    c.bump = 0.48
    c.yawOffset = 0
    c.yawOffset = heading - bodyYaw(c)
  }
  if (force > 3.8) {
    c.boost = c.charge = c.chargeDirection = c.chargeUntil = 0
    c.clean = 0
  }
}
type Contact = NonNullable<ReturnType<typeof intersect>>
function impulse(cars: Two<Car>, a: Body, b: Body, h: Contact, angular: Two<number>) {
  const [one, two] = cars,
    { nx, nz, x, z } = h
  const ax = x - a.px,
    az = z - a.pz
  const bx = x - b.px,
    bz = z - b.pz
  const va = velocity(one, a),
    vb = velocity(two, b)
  const dx = vb.x - va.x + az * angular[0] - bz * angular[1]
  const dz = vb.z - va.z - ax * angular[0] + bx * angular[1]
  const approach = -(dx * nx + dz * nz)
  if (approach <= 0) return
  const armA = ax * nz - az * nx,
    armB = bx * nz - bz * nx
  const bounce = 0.18 * smooth(0.25, 7, approach)
  const load = ((1 + bounce) * approach) / (2 + (armA * armA + armB * armB) / INERTIA)
  const tangentA = ax * nx + az * nz,
    tangentB = bx * nx + bz * nz
  const slip = dz * nx - dx * nz
  const drag = clamp(
    -slip / (2 + (tangentA * tangentA + tangentB * tangentB) / INERTIA),
    -0.18 * load,
    0.18 * load,
  )
  const px = nx * load - nz * drag,
    pz = nz * load + nx * drag
  const before = energy(one) + energy(two)
  setVelocity(one, a, va.x - px, va.z - pz, one.spin - (armA * load + tangentA * drag) / INERTIA, load)
  setVelocity(two, b, vb.x + px, vb.z + pz, two.spin + (armB * load + tangentB * drag) / INERTIA, load)
  // Prescribed steering and curvature can do work at a corner of the
  // footprint. Never let that work create kinetic energy on repeated rubs.
  const after = energy(one) + energy(two)
  if (after > before && after > 0) {
    const ratio = Math.sqrt(before / after)
    for (const c of cars) {
      c.v *= ratio
      c.side *= ratio
      c.spin *= ratio
    }
  }
  return { strength: load, scrub: Math.min(Math.abs(slip), load * 8) }
}

// Keep the established driving limit, covering the last centimetre of
// tyre and the front wing at high yaw with the same hull as car contact.
export function pairRail(yaw: number, side: number) {
  return Math.min(railLimit(yaw), HALF - reach(yaw, side))
}
const pairStep = { deferFinish: true, rail: pairRail }

// A rail supports load from a pinned car in the same step as the car
// impulse. Keep tangential motion, dissipate the outward component.
function constrain(c: Car) {
  const heading = bodyYaw(c)
  if (c.s < GRID_BACK) {
    c.s = GRID_BACK
    if (c.v < 0) {
      // At the apron corner stopping the wheels also changes rollingYaw.
      // Carry the pre-stop heading, then project against the side rail.
      c.v = c.side = c.spin = 0
      c.slowYaw += heading - bodyYaw(c)
    }
  }
  const sign = Math.sign(c.u)
  const bound = pairRail(heading, sign)
  if (Math.abs(c.u) >= bound - 1e-5) {
    c.u = sign * Math.min(bound, Math.abs(c.u))
    if (sign * c.side > 0) {
      const along = Math.sqrt(Math.max(0, c.v * c.v - c.side * c.side))
      const v = Math.max(0, along - Math.abs(c.side) * 0.14)
      c.v = Math.sign(c.v) * v
      c.side = 0
      c.onRail = true
      c.boost = c.charge = c.clean = 0
      c.bump = 0.48
      c.yawOffset = 0
      c.yawOffset = heading - bodyYaw(c)
    }
  }
}
function shift(c: Car, b: Body, x: number, z: number) {
  c.s += (b.fx * x + b.fz * z) * b.scale
  c.u += b.fx * z - b.fz * x
  constrain(c)
}

// Swept, adaptive substeps only inside the close-pass envelope. Account for
// rotation as well as relative translation. In free air the exact same 120 Hz
// integrator as the solo car runs once, independent of display frequency.
function collide(track: Course, m: Match, seatA: number, seatB: number, startA: Pose, startB: Pose) {
  const one = m.cars[seatA],
    two = m.cars[seatB]
  const endA = now(one),
    endB = now(two)
  const motion =
    Math.abs(endA.s - startA.s - (endB.s - startB.s)) +
    Math.abs(endA.u - startA.u - (endB.u - startB.u)) +
    2.9 * (Math.abs(endA.yaw - startA.yaw) + Math.abs(endB.yaw - startB.yaw))
  const steps = clamp(Math.ceil(motion / 0.09), 1, 24)
  const sample = (p: Pose, q: Pose, t: number) =>
    body(track, { s: mix(p.s, q.s, t), u: mix(p.u, q.u, t), yaw: mix(p.yaw, q.yaw, t) })
  for (let i = 1; i <= steps; i++) {
    const f = i / steps
    const a = sample(startA, endA, f),
      b = sample(startB, endB, f)
    const h = intersect(a, b)
    if (!h) continue
    const va = velocity(one, a),
      vb = velocity(two, b)
    const intoA = va.x * h.nx + va.z * h.nz
    const intoB = -vb.x * h.nx - vb.z * h.nz
    const closing = intoA + intoB
    const first = intoA > intoB
    const attacker = first ? one : two
    if (closing > 3.5 && attacker.nitroActive && intoA !== intoB) {
      const attackerBody = first ? a : b,
        sign = first ? 1 : -1
      knockdown(
        attacker,
        first ? two : one,
        sign * (attackerBody.fx * h.nx + attackerBody.fz * h.nz),
        sign * (attackerBody.fx * h.nz - attackerBody.fz * h.nx),
        closing,
      )
      m.rub = 0
      m.touch = null
      return
    }
    const angular = (c: Car, p: Pose, q: Pose) =>
      clamp((q.yaw - p.yaw + (track.at(q.s).yaw - track.at(p.s).yaw)) * HZ, c.spin - 3, c.spin + 3)
    const push = impulse([one, two], a, b, h, [angular(one, startA, endA), angular(two, startB, endB)])
    if (push) {
      const va2 = velocity(one, a),
        vb2 = velocity(two, b)
      const dt = DT * (1 - f)
      shift(one, a, (va2.x - va.x) * dt, (va2.z - va.z) * dt)
      shift(two, b, (vb2.x - vb.x) * dt, (vb2.z - vb.z) * dt)
      if (push.strength > 0.035) m.rub = 1
      if (
        push.strength > 0.23 &&
        (!m.touch || m.tick - m.touch.tick > 16 || push.strength > m.touch.strength * 1.8)
      ) {
        m.touch = {
          ...push,
          tick: m.tick,
          s: a.s + ((h.x - a.px) * a.fx + (h.z - a.pz) * a.fz) * a.scale,
          u: a.u + (h.z - a.pz) * a.fx - (h.x - a.px) * a.fz,
          side: h.nz * a.fx - h.nx * a.fz,
          a: seatA,
          b: seatB,
        }
      }
    }
    // Resolve the joint constraints. Alternate projections converge even
    // with a car backed into the very end of the apron beside a barrier.
    for (let k = 0; k < 16; k++) {
      const c = body(track, now(one)),
        d = body(track, now(two))
      const hit = intersect(c, d)
      if (!hit || hit.depth < 0.00001) break
      const x = (hit.depth + 0.00002) * hit.nx * 0.5,
        z = (hit.depth + 0.00002) * hit.nz * 0.5
      shift(one, c, -x, -z)
      shift(two, d, x, z)
    }
    return
  }
}

export function stepPair(m: Match, t: Course, input: Input[], contact = true, active?: boolean[]) {
  const n = m.cars.length
  const old = m.cars.map(now)
  m.tick++
  m.rub = Math.max(0, m.rub - DT * 7)
  // During the short recovery window the front tyres regain grip along
  // the displaced nose. Turn some forward speed into lateral slip, so
  // catching a quarter hit actually changes the line.
  for (let seat = 0; seat < n; seat++) {
    if (active && !active[seat]) continue
    const c = m.cars[seat]
    if (!c.bump || c.finish) continue
    c.bump = input[seat].reset ? 0 : Math.max(0, c.bump - DT)
    const pull = clamp(c.yawOffset, -0.24, 0.24) * c.v * DT * 2.75 * smooth(0, 0.38, c.bump)
    c.side = clamp(c.side + pull, -Math.abs(c.v), Math.abs(c.v))
  }
  for (let seat = 0; seat < n; seat++) {
    if (active && !active[seat]) continue
    const c = m.cars[seat]
    tick(c, t, input[seat], HANDLING, pairStep)
    if (!c.finish) constrain(c)
  }
  if (contact) {
    for (let i = 0; i < n; i++) {
      if (active && !active[i]) continue
      const a = m.cars[i]
      if (a.respawnAt || a.ticks < a.immuneUntil || a.finish) continue
      for (let j = i + 1; j < n; j++) {
        if (active && !active[j]) continue
        const b = m.cars[j]
        if (b.respawnAt || b.ticks < b.immuneUntil || b.finish) continue
        if (Math.abs(a.s - b.s) >= 8) continue
        if (input[i].reset || input[j].reset) {
          if (input[i].reset && input[j].reset) {
            a.u = -GRID_SIDE
            b.u = GRID_SIDE
          } else {
            const reset = input[i].reset ? a : b,
              other = reset === a ? b : a
            reset.u = other.u >= 0 ? -4.2 : 4.2
            if (penetration(t, reset, other) > 0) reset.s = Math.max(GRID_BACK, reset.s - 9)
          }
        } else collide(t, m, i, j, old[i], old[j])
      }
    }
  }
  for (let seat = 0; seat < n; seat++) {
    if (active && !active[seat]) continue
    crossLine(m.cars[seat], t, old[seat].s)
  }
}

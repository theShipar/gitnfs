// The clock, packet layout and multi-car integrator are shared by Chrome,
// WebKit and the room owner. No graphics or browser APIs belong here.
import { demo, year, type Year } from './calendar.ts'
import { dailyTrack, generation, type Course } from './course.ts'
import { grid, MAX_PLAYERS, stepPair, type Match, type Seat } from './contact.ts'
import { HANDLING, HZ, start, type Car } from './drive.ts'
import { digest, id, keys } from './replay.ts'

export { MAX_PLAYERS }

// Includes contact geometry, input timing, multi-player seats and lights handshake.
export const PROTOCOL = 6
// Check a rendered frame in the final hold, after all five lights are on.
export const CHECK_LIGHTS = 1250
export const COMMIT_START = 460
export const TICK_MS = 1000 / HZ
// This is input *arrival* headroom at the authority. Clients drive at
// the synchronized present, never waiting for an input to make a round trip.
export const HEADROOM = 92
// Extra ticks available to an ordered burst after a radio / TCP stall.
// A present client can still be one frame ahead of the owner's clock.
const RESERVE = 32
const QUEUE = 48
export const NEUTRAL = 7
export const RACE_LIMIT = 4 * 60 * HZ
export const LAST_CAR = 45 * HZ
export const REJOIN = 15000
export const seats = [0, 1] as const

export function raceYear(value: unknown): Year {
  if (value === null) return demo()
  const data = year(value)
  if (data.origin !== 'github') throw Error('GitHub or demo required')
  return dailyTrack(data)
}

export function signature(t: Course) {
  // Compare generated geometry too. Same dates with different generator
  // code are not agreement, even when a client has old cached assets.
  const geometry = t.knots
    .filter((_, i) => i % 12 === 0)
    .map((p) => [p.s, p.z, p.y, p.bank].map((v) => Math.round(v * 1e4)))
  const y = t.cal.data
  return [PROTOCOL, HANDLING, generation(y), id(y), digest(JSON.stringify(geometry))].join('.')
}

export type Phase = 'lobby' | 'grid' | 'race' | 'result'
export type Outcome = {
  times: number[]
  order: number[]
  winner: Seat | null
  margin: number | null
  why: 'finish' | 'timeout' | 'left'
}
export function result(
  m: Match,
  why: Outcome['why'] = 'finish',
  departed?: Seat,
  participants?: boolean[],
): Outcome {
  const n = m.cars.length
  const times = m.cars.map((c, i) => (!participants || participants[i] ? c.finish : 0))
  const order: number[] = []
  for (let i = 0; i < n; i++) {
    if (!participants || participants[i]) order.push(i)
  }
  order.sort((a, b) => {
    const ta = times[a],
      tb = times[b]
    if (ta && tb) return ta - tb || a - b
    if (ta) return -1
    if (tb) return 1
    if (a === departed) return 1
    if (b === departed) return -1
    return m.cars[b].s - m.cars[a].s || a - b
  })
  const first = order[0],
    second = order[1]
  const a = first !== undefined ? times[first] : 0
  const b = second !== undefined ? times[second] : 0
  let winner: Seat | null = null
  let margin: number | null = null
  if (a > 0) {
    winner = a === b ? null : first
    margin = b > 0 ? Math.abs(b - a) : null
  } else if (why === 'left' && departed !== undefined) {
    winner = order.find((i) => i !== departed) ?? null
  }
  return { times, order, winner, margin, why }
}
export type Status = {
  t: 'status'
  r: number
  phase: Phase
  rematch?: boolean
  armed: boolean
  maxPlayers: number
  active: boolean[]
  connected: boolean[]
  prepared: boolean[]
  ready: boolean[]
  again: boolean[]
  launch: number
  duration: number
  now: number
  outcome?: Outcome
}
export type Welcome = {
  t: 'seat'
  id: string
  ticket: string
  seat: Seat
  date: Year | null
  tag: string
  now: number
  r: number
  seq: number
}
export type Command = [seq: number, tick: number, code: number]
export type Frame = {
  t: 'frame'
  r: number
  now: number
  tick: number
  // Red's elapsed time minus Blue's at the trailing car's station (2-player).
  gapMs?: number
  active: boolean[]
  cars: number[][]
  touch: Match['touch']
  rub: number
  last: Command[]
  queue: Command[][]
}
export type Patch = { t: 'input'; r: number; seat: Seat; commands: Command[] }
export type WireMessage =
  Welcome | Frame | Status | Patch | { t: 'pong'; now: number; stamp: number } | { t: 'error'; why: string }

const fields = [...Object.keys(start()), 'bump'] as (keyof Car)[]
const finishIndex = fields.indexOf('finish')
export const packedFinish = (v: number[]) => v[finishIndex]
export const packCar = (c: Car) => fields.map((k) => Number(c[k] ?? 0))
export function unpackCar(v: number[]): Car {
  const c: Car = start()
  for (let j = 0; j < fields.length; j++) {
    const key = fields[j]
    Object.assign(c, { [key]: typeof c[key] === 'boolean' ? !!v[j] : v[j] })
  }
  return c
}
export function unpackMatch(frame: Frame): Match {
  return {
    tick: frame.tick,
    touch: frame.touch,
    rub: frame.rub,
    cars: frame.cars.map(unpackCar),
  }
}

export function validCommand(c: unknown): c is Command {
  return (
    Array.isArray(c) &&
    c.length === 3 &&
    c.every(Number.isSafeInteger) &&
    c[0] > 0 &&
    c[0] < 1000000 &&
    c[1] >= 1 &&
    c[1] <= RACE_LIMIT + 1 &&
    c[2] >= 0 &&
    c[2] < 256 &&
    (c[2] === 15 || (c[2] & 15) !== 15)
  )
}

// Apply a reset once. A silent controller first coasts, then brakes
// without engaging reverse. The same decay runs during prediction.
export function controls(last: Command, tick: number, c: Car) {
  const age = tick - last[1]
  if (age > 32) return age > 58 && c.v > 1 ? NEUTRAL + 32 : NEUTRAL
  return age > 0 && last[2] === 15 ? NEUTRAL : last[2]
}

export function simulate(
  m: Match,
  course: Course,
  last: Command[],
  queue: Command[][],
  active?: boolean[],
) {
  const tick = m.tick + 1
  const n = m.cars.length
  const codes: number[] = []
  for (let seat = 0; seat < n; seat++) {
    const q = queue[seat]
    while (q.length && q[0][1] <= tick) last[seat] = q.shift()!
    codes.push(active && !active[seat] ? NEUTRAL : controls(last[seat], tick, m.cars[seat]))
  }
  stepPair(
    m,
    course,
    codes.map((c) => keys(c)),
    true,
    active,
  )
  return n === 2 ? codes[0] | (codes[1] << 8) : codes
}

export function fresh(count = 2): Command[] {
  return Array.from({ length: count }, () => [0, 0, NEUTRAL] as Command)
}

// The owner records just the centreline distance at each confirmed tick.
// Forward steps are indexed by their starting station. After reversing or
// recovering, a new crossing supersedes the earlier one at that station.
export class PassageTimes {
  private positions: number[]
  private forward: number[] = []
  constructor(initial = 0) {
    this.positions = [initial]
  }
  record(s: number) {
    const i = this.positions.length - 1
    const start = this.positions[i]
    if (s > start) {
      while (this.forward.length && this.positions[this.forward.at(-1)!] >= start) this.forward.pop()
      this.forward.push(i)
    }
    this.positions.push(s)
  }
  at(s: number, finish = 0) {
    let lo = 0,
      hi = this.forward.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.positions[this.forward[mid]] <= s) lo = mid + 1
      else hi = mid
    }
    if (!lo) return
    const i = this.forward[lo - 1]
    const a = this.positions[i],
      b = this.positions[i + 1]
    if (s > b) return
    const start = i * TICK_MS
    // The timing beam can be crossed partway through the last tick.
    const end = finish && b === this.positions.at(-1) ? finish : (i + 1) * TICK_MS
    return start + ((s - a) / (b - a)) * (end - start)
  }
}

export class Authority {
  track: Course
  match: Match
  round: number
  count: number
  active: boolean[]
  participants: boolean[]
  queue: Command[][]
  last: Command[]
  firstFinish = 0
  private passages: PassageTimes[]
  constructor(t: Course, round: number, count = 2, active?: boolean[]) {
    this.track = t
    this.count = count
    this.active = active ? active.slice(0, count) : Array(count).fill(true)
    this.participants = [...this.active]
    this.match = grid(round, count, this.active)
    this.round = round
    this.queue = Array.from({ length: count }, () => [])
    this.last = fresh(count)
    this.passages = this.match.cars.map((c) => new PassageTimes(c.s))
  }
  retire(seat: Seat) {
    if (seat >= 0 && seat < this.count) this.active[seat] = false
  }
  seq(seat: Seat) {
    if (seat < 0 || seat >= this.count) return 0
    return (this.queue[seat].at(-1) ?? this.last[seat])[0]
  }
  accept(seat: Seat, batch: unknown, elapsed = 0): Command[] | undefined {
    if (seat < 0 || seat >= this.count || !this.active[seat]) return []
    if (!Array.isArray(batch) || !batch.length || batch.length > 16 || !batch.every(validCommand)) return
    const q = this.queue[seat]
    const tick = this.match.tick
    // If the peer stalls, an on-time client can be ahead of the current
    // simulation. Bound both the lead on the actual clock and queue size.
    const latest = Math.max(tick + 32, Math.floor(elapsed / TICK_MS) + 6)
    const accepted: Command[] = []
    let last = q.at(-1) ?? this.last[seat]
    for (const [seq, n, c] of batch) {
      if (seq <= last[0] || n < tick - 72) continue
      if (n > latest || seq > last[0] + 1024) return
      // A slow owner can also miss a pump. Ignore excess on-time input
      // until it catches up instead of disconnecting a healthy sender.
      if (n > tick + QUEUE) continue
      // Late controls take effect on the first unresolved tick. Never
      // rewind either car, let a duplicate spend a boost, or accept an
      // unbounded queue from a clock that ran ahead.
      const at = Math.max(tick + 1, n, last[1])
      last = [seq, at, c]
      accepted.push(last)
    }
    // Merge each tick in place. Unique future ticks are bounded by QUEUE.
    for (const command of accepted) {
      const tail = q.at(-1)
      if (tail?.[1] === command[1]) {
        if (tail[2] === 15) command[2] = 15
        q.pop()
      }
      q.push(command)
    }
    return accepted
  }
  // Newer controls can only replace the last stamp or follow it. Resolve
  // the shared prefix immediately, even inside the usual arrival budget.
  // During a stall, leave a short unresolved window for a steering tap and
  // its release arriving together. Neither browser waits for this clock.
  target(elapsed: number) {
    const due = Math.floor((elapsed - HEADROOM) / TICK_MS)
    let known = Math.floor(elapsed / TICK_MS)
    let reserve = 0
    for (let seat = 0; seat < this.count; seat++) {
      if (!this.active[seat] || this.match.cars[seat].finish) continue
      const stamp = (this.queue[seat].at(-1) ?? this.last[seat])[1]
      known = Math.min(known, stamp - 1)
      // There is no held control to preserve before the first sample.
      if (!stamp) continue
      // Pay back the reserve as the stale controller coasts and stops.
      // No silent seat can pin physics or delay a finish indefinitely.
      const behind = due - stamp
      reserve = Math.max(reserve, Math.min(RESERVE, behind, 72 - behind))
    }
    return Math.max(known, due - reserve)
  }
  advance(to: number, record?: (packed: number | number[]) => void, impact?: () => void) {
    const m = this.match
    const target = Math.min(to, m.tick + 48, RACE_LIMIT)
    while (m.tick < target) {
      const touch = m.touch
      const packed = simulate(m, this.track, this.last, this.queue, this.active)
      for (let i = 0; i < this.count; i++) {
        if (this.active[i]) this.passages[i].record(m.cars[i].s)
      }
      record?.(packed)
      // A burst can span two separate knocks. Preserve the first one.
      if (touch !== m.touch && m.tick < target) impact?.()
      let anyFinish = false
      let allFinish = true
      for (let i = 0; i < this.count; i++) {
        if (!this.active[i]) continue
        if (m.cars[i].finish) anyFinish = true
        else allFinish = false
      }
      if (anyFinish) {
        if (!this.firstFinish) this.firstFinish = m.tick
        if (allFinish) return result(m, 'finish', undefined, this.participants)
        if (m.tick - this.firstFinish >= LAST_CAR) return result(m, 'timeout', undefined, this.participants)
      }
    }
    if (m.tick === RACE_LIMIT) return result(m, 'timeout', undefined, this.participants)
  }
  private gapMs() {
    if (this.count !== 2 || !this.active[0] || !this.active[1]) return
    const { cars, tick } = this.match
    const [red, blue] = cars
    if (red.finish && blue.finish) return red.finish - blue.finish
    if (red.s === blue.s) return 0
    const leader = red.s > blue.s ? 0 : 1
    const station = cars[1 - leader].s
    if (station < 0) return
    const crossed = this.passages[leader].at(station, cars[leader].finish)
    if (crossed === undefined) return
    return (leader ? 1 : -1) * Math.round(tick * TICK_MS - crossed)
  }
  frame(now: number): Frame {
    const m = this.match
    return {
      t: 'frame',
      r: this.round,
      now,
      tick: m.tick,
      gapMs: this.gapMs(),
      active: this.active,
      cars: m.cars.map(packCar),
      touch: m.touch,
      rub: m.rub,
      last: this.last,
      queue: this.queue,
    }
  }
}

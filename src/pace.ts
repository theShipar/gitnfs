import type { Course } from './course.ts'
import { pilot, start, tick, time, HZ } from './drive.ts'
import { code, keys } from './replay.ts'

type Mark = { name: string; ms: number }
const targets = new WeakMap<Course, Mark[]>()

// A calendar full of chicanes should have a different target from a fast
// coastal route of equal length. Run one qualifying lap through the same
// quantised inputs a player can record. It never becomes a player or ghost.
function qualify(track: Course) {
  const car = start(),
    route = [0]
  while (!car.finish && car.ticks < HZ * 150) {
    tick(car, track, keys(code(pilot(car, track))))
    if (car.ticks % 6 === 0 || car.finish) route.push(car.s)
  }
  const line = (name: string, allowance: number) => ({
    name,
    ms: 500 * Math.ceil((car.finish * allowance) / 500),
  })
  const marks = car.finish ? [line('Gold', 1.012), line('Silver', 1.085), line('Bronze', 1.2)] : []
  targets.set(track, marks)
  profiles.set(track, route)
  return marks
}

export function pace(track: Course, ms = Infinity) {
  const marks = targets.get(track) ?? qualify(track)
  const better = marks.findIndex((m) => ms <= m.ms)
  const earned = marks[better]
  const next = better < 0 ? marks.at(-1) : marks[better - 1]
  const target = next
    ? next.name.toUpperCase() + ' ' + time(next.ms)
    : Number.isFinite(ms)
      ? 'BEST ' + time(ms)
      : undefined
  return { earned, next, target }
}

// Pace markers follow the qualifying car's actual braking and cornering
// profile, scaled to each medal time. They never enter the records table.
const profiles = new WeakMap<Course, number[]>()
export function paceField(track: Course, ms: number, s: number) {
  const marks = targets.get(track) ?? qualify(track)
  const route = profiles.get(track)!
  let lo = 0,
    hi = route.length - 1
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1
    if (route[mid] < s) lo = mid
    else hi = mid
  }
  const fraction =
    (lo + Math.max(0, Math.min(1, (s - route[lo]) / Math.max(0.001, route[hi] - route[lo])))) /
    (route.length - 1)
  return marks.map(({ name, ms: finish }, i) => {
    const at = Math.min(1, ms / finish) * (route.length - 1),
      index = Math.floor(at)
    return {
      name: name.toUpperCase(),
      s: route[index] + ((route[index + 1] ?? route[index]) - route[index]) * (at - index),
      delta: finish * fraction - ms,
      color: ['#ffe347', '#77efff', '#ff7040'][i],
    }
  })
}

import { grid, racePack } from '../src/pack.ts'
import { demo } from '../src/calendar.ts'
import { course } from '../src/course.ts'
import { start, tick, pilot, perfectWindow } from '../src/drive.ts'
const t = course(demo()),
  p = start(),
  pack = grid(),
  stats = pack.map(() => [0, 0, 0])
let order = '',
  moves = 0
while (!p.finish && p.ticks < 24000) {
  tick(p, t, { ...pilot(p, t), nitro: perfectWindow(p) || (!p.nitroActive && p.ticks % 180 === 0) })
  racePack(pack, t, p)
  pack.forEach(({ car: c }, i) => {
    stats[i][0] += +c.nitroActive
    stats[i][1] += +(Math.abs(c.slip) > 0.2)
    stats[i][2] += +(Math.abs(c.s - p.s) < 90)
  })
  const next = [...pack]
    .sort((a, b) => b.s - a.s)
    .map((a) => a.name)
    .join()
  if (order !== next) moves++
  order = next
}
console.log(
  p.finish,
  moves,
  pack.map(({ s, car }, i) => [Math.round(s - p.s), car.hits, ...stats[i]]),
)

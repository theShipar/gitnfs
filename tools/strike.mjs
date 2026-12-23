import { Recorder } from '../src/replay.ts'
import { grid } from '../src/pack.ts'
import { demo } from '../src/calendar.ts'
import { course } from '../src/course.ts'
import { pilot, perfectWindow } from '../src/drive.ts'

// Load the right lane under boost, then brake across an oncoming rival's
// passing line. All contacts emerge from the same inputs as the live game.
export function strikeLap() {
  const t = course(demo()),
    r = new Recorder(t)
  r.field = grid()
  const p = r.car,
    events = []
  while (!p.finish && p.ticks < 24000) {
    const k = p.ticks,
      cmd = pilot(p, t)
    if (k < 480) {
      if (k < 48) cmd.turn = -1
      cmd.gas = true
      cmd.brake = cmd.drift = false
    }
    if (p.knockdowns && k > 1390 && k < 1550 && !events.some((e) => e[0] === 'down')) {
      cmd.brake = true
      cmd.gas = false
      cmd.turn = -0.6
    }
    cmd.nitro = perfectWindow(p) || (!p.nitroActive && k % 180 === 0)
    r.step(cmd)
    if (p.scoredAt === p.ticks) events.push(['hit', p.ticks])
    if (p.wreckAt === p.ticks) events.push(['down', p.ticks])
  }
  return { inputs: Array.from(r.inputs.slice(0, p.ticks)), events, finish: p.finish }
}

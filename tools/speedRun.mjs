// Deterministic full-distance handling and camera check. No records submitted.
import { demo } from '../src/calendar.ts'
import { course } from '../src/course.ts'
import { pilot, HZ } from '../src/drive.ts'
import { writeFileSync } from 'node:fs'
import { Recorder, Replay, pack, event } from '../src/replay.ts'
import { direct } from '../src/director.ts'
import { PerspectiveCamera } from 'three'
const track = course(demo()),
  run = new Recorder(track),
  c = run.car
const camera = new PerspectiveCamera()
let doubles = 0,
  shots = 0,
  frames = 0,
  previous = 0,
  maxFovStep = 0,
  drifts = 0,
  sliding = false
while (!c.finish && c.ticks < 18000) {
  const input = pilot(c, track)
  const next = track.turns.find((turn) => turn.s > c.s + 12)
  if (c.nitroActive && next && next.s - c.s < (c.perfect ? 108 : 60) && c.v > next.speed) {
    input.brake = true
    input.gas = false
  }
  input.nitro = c.stock > 0 && !c.boost && input.gas && c.v >= 75 && !input.drift
  if (c.nitroActive && !c.rehit && c.ticks - c.firedAt >= 1.5 * HZ && input.gas) input.nitro = true
  if (input.drift && !sliding) drifts++
  sliding = input.drift
  run.step(input)
  if (c.firedAt === c.ticks) shots++
  if (c.perfectAt === c.ticks) doubles++
  if (c.nitroActive) frames++
  if (c.ticks % 2 === 0) {
    direct(camera, c, track, 1440, 900, 8, 0, false, false, 1)
    if (previous) maxFovStep = Math.max(maxFovStep, Math.abs(camera.fov - previous))
    previous = camera.fov
  }
}
const replay = new Replay(track, run.save())
if (!shots || !c.finish || replay.result.finish !== c.finish || !Number.isFinite(maxFovStep))
  throw Error('invalid test lap')
console.log({
  doubles,
  drifts,
  shots,
  boostSeconds: frames / HZ,
  peak: c.peak * 3.6,
  finish: c.finish,
  hits: c.hits,
  perfect: c.boosts,
  maxFovStep,
})
if (process.argv[2]) {
  const cup = event([demo()])
  cup.a.push(run.save())
  writeFileSync(process.argv[2], pack(cup), { flag: 'wx' })
}

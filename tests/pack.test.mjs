import { test } from 'node:test'
import assert from 'node:assert/strict'
import { grid, racePack, contact } from '../src/pack.ts'
import { demo } from '../src/calendar.ts'
import { course } from '../src/course.ts'
import { start, tick, pilot } from '../src/drive.ts'
test('seven rivals race independently and change order with bounded contact corrections', () => {
  const t = course(demo()),
    player = start(),
    cars = grid()
  assert.equal(new Set(cars.map((r) => r.name)).size, 7)
  const order = () =>
    [...cars]
      .sort((a, b) => b.s - a.s)
      .map((r) => r.name)
      .join()
  const first = order(),
    sliding = new Set(),
    burning = new Set()
  let passed = false
  for (let n = 0; n < 3600; n++) {
    tick(player, t, pilot(player, t))
    const s = player.s
    racePack(cars, t, player)
    assert(Math.abs(player.s - s) < 0.35)
    if (n % 30 === 0 && order() !== first) passed = true
    cars.forEach((r) => {
      if (Math.abs(r.car.slip) > 0.2) sliding.add(r.name)
      if (r.car.nitroActive) burning.add(r.name)
    })
  }
  assert(passed)
  assert.equal(sliding.size, 7)
  assert.equal(burning.size, 7)
  assert(cars.every((r) => r.s > 500 && r.s === r.car.s && Number.isFinite(r.delta)))
})
import { Recorder, Replay, pack, unpack, event } from '../src/replay.ts'
test('side and rear impacts share momentum and separate the chassis', () => {
  for (const side of [true, false]) {
    const a = { ...start(), v: 64, side: side ? 7 : 0, s: 100 }
    const b = { ...start(), v: side ? 64 : 48, s: side ? 100 : 104, u: side ? 2 : 0 }
    contact(a, b, 1000)
    assert.equal(a.hits, 1)
    assert.equal(b.hits, 1)
    assert(side ? a.side < 7 && b.side > 0 && b.u - a.u > 2 : a.v < 64 && b.v > 48 && b.s - a.s > 4)
  }
})
test('an eight-car lap reproduces its contacts through the share format', () => {
  const y = demo(),
    t = course(y),
    r = new Recorder(t)
  r.field = grid()
  while (!r.car.finish && r.car.ticks < 20000) r.step(pilot(r.car, t))
  const cup = event([y])
  cup.a.push(r.save())
  const replay = new Replay(t, unpack(pack(cup)).a[0])
  assert(replay.result.bumpAt > 0)
  assert.deepEqual(replay.result, r.car)
})
test('a nitro strike in either order wrecks only the target for exactly five seconds', () => {
  const t = course(demo())
  for (const swap of [false, true]) {
    const hitter = { ...start(), v: 80, s: 100, nitroActive: true, boost: 1, ticks: 120 }
    const victim = { ...start(), v: 40, s: 104, ticks: 120 }
    contact(swap ? victim : hitter, swap ? hitter : victim, t.length)
    assert.equal(hitter.knockdowns, 1)
    assert.equal(victim.respawnAt, 720)
    for (let i = 0; i < 599; i++) tick(victim, t, { ...pilot(victim, t), reset: true })
    assert.equal(victim.s, 104)
    assert.equal(victim.v, 0)
    tick(victim, t, pilot(victim, t))
    assert.equal(victim.respawnAt, 0)
    assert(victim.v > 0)
    contact(hitter, victim, t.length)
    assert.equal(hitter.knockdowns, 1)
  }
})
test('a separating pair and an unboosted rear impact do not award a knockdown', () => {
  const a = { ...start(), v: 26, s: 10, nitroActive: true },
    b = { ...start(), s: 14, v: 47 }
  contact(a, b, 500)
  assert.equal(a.knockdowns, 0)
  a.s = 10
  b.s = 14
  a.v = 60
  a.nitroActive = false
  b.nitroActive = true
  contact(a, b, 500)
  assert.equal(b.knockdowns, 0)
})
test('boosted paint trades below the closing threshold stay ordinary contacts', () => {
  const a = { ...start(), s: 50, v: 62, nitroActive: true, boost: 1 },
    b = { ...start(), s: 54.6, v: 61 }
  contact(a, b, 800)
  assert.equal(b.respawnAt, 0)
  assert.equal(a.knockdowns, 0)
})

test('a full street race keeps rank and both nitro strikes on reload', async () => {
  const { strikeLap } = await import('../tools/strike.mjs')
  const { Recorder, Replay, keys } = await import('../src/replay.ts')
  const { inputs, events, finish } = strikeLap()
  assert.deepEqual(
    events.map(([event]) => event),
    ['hit', 'down', 'hit'],
  )
  const t = course(demo()),
    r = new Recorder(t)
  r.field = grid()
  for (const input of inputs) r.step(keys(input))
  const replay = new Replay(t, r.save())
  assert.equal(replay.place, 1)
  assert.equal(replay.result.knockdowns, 2)
  assert.equal(replay.result.finish, finish)
})

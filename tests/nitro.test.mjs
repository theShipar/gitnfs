import { test } from 'node:test'
import assert from 'node:assert/strict'
import { idle, start, tick, BOOST_CHARGE, HZ, pilot } from '../src/drive.ts'
import { demo } from '../src/calendar.ts'
import { course } from '../src/course.ts'
import { Recorder, Replay, code, keys } from '../src/replay.ts'
const gas = { ...idle(), gas: true }
const fire = { ...gas, nitro: true }
const straight = { cal: { data: {} }, length: 5000, at: () => ({ grade: 0, k: 0, bank: 0 }) }
test('nitro requires throttle, spends once per press, and recovery cannot refill it', () => {
  const c = start()
  assert.equal(c.stock, 1)
  tick(c, straight, { ...fire, gas: false })
  assert.equal(c.stock, 1)
  tick(c, straight, gas)
  tick(c, straight, fire)
  assert(c.nitroActive)
  assert.equal(c.stock, 0)
  for (let i = 0; i < HZ * 2; i++) tick(c, straight, fire)
  assert(c.nitroActive)
  for (let i = 0; i < HZ * 8 - 1; i++) tick(c, straight, fire)
  assert(c.nitroActive)
  tick(c, straight, fire)
  tick(c, straight, fire)
  assert(!c.nitroActive)
  tick(c, straight, { ...idle(), reset: true })
  assert.equal(c.stock, 0)
})
test('a charged corner awards one banked shot alongside exit boost', () => {
  const c = { ...start(), clean: 2, v: 65 }
  const bend = { ...straight, at: () => ({ grade: 0, k: 0.009, bank: 0 }) }
  for (let i = 0; i < 72; i++) tick(c, bend, { ...gas, turn: 1, drift: true })
  assert.equal(c.charge, BOOST_CHARGE)
  tick(c, bend, gas)
  assert.equal(c.stock, 2)
  assert(c.boost > 0)
  tick(c, bend, fire)
  assert.equal(c.stock, 2)
})
test('current handling replays a manual boost without changing version 6 recovery', () => {
  assert(keys(135, 6).reset)
  assert(keys(135, 7).nitro)
  assert(keys(code({ ...idle(), reset: true })).reset)
  const track = course(demo()),
    rec = new Recorder(track)
  while (!rec.car.finish && rec.car.ticks < 18000)
    rec.step({ ...pilot(rec.car, track), nitro: rec.car.ticks === 4 })
  const replay = new Replay(track, rec.save())
  assert(replay.samples[5].nitroActive)
  assert.equal(replay.result.finish, rec.car.finish)
})
test('short slides bank partial nitro and legacy v7 burns at its original rate', () => {
  const c = { ...start(), clean: 2, v: 32 }
  const bend = { ...straight, at: () => ({ grade: 0, k: 0.009, bank: 0 }) }
  for (let i = 0; i < 30; i++) tick(c, bend, { ...gas, turn: 1, drift: true })
  tick(c, bend, gas)
  assert(c.reserve > 0 && c.reserve < 1)
  assert.equal(c.boost, 0)
  const old = start()
  tick(old, straight, fire, 7)
  for (let i = 0; i < HZ * 2; i++) tick(old, straight, gas, 7)
  assert(!old.nitroActive)
})
test('a timed second press increases top speed without spending another tank', () => {
  for (const [delay, success] of [
    [60, false],
    [180, true],
    [330, false],
  ]) {
    const c = { ...start(), stock: 2, v: 77 }
    tick(c, straight, fire)
    for (let i = 1; i < delay; i++) tick(c, straight, gas)
    tick(c, straight, fire)
    assert.equal(c.perfect, success)
    assert.equal(c.stock, 1)
    for (let i = 0; i < 2 * HZ; i++) tick(c, straight, gas)
    assert.equal(c.v > 87, success)
  }
})
test('perfect burn pays 35 percent once, normal burn survives a missed tap and a rail hit', () => {
  for (const delay of [45, 185]) {
    const c = start()
    tick(c, straight, fire)
    for (let n = 1; n < 1250; n++) {
      if (n === 240) {
        c.u = 9
        c.side = 18
      }
      tick(c, straight, n === delay ? fire : gas)
      if (n === 260) {
        assert(c.hits)
        assert(c.nitroActive)
      }
    }
    assert.equal(c.reserve, delay === 185 ? 0.35 : 0)
    assert.equal(c.nitroActive, false)
  }
})
test('three bottles can be banked, version 10 retains two', () => {
  const bend = { ...straight, at: () => ({ grade: 0, k: 0.009, bank: 0 }) }
  for (const version of [10, 11]) {
    const c = { ...start(), stock: 2, clean: 2, v: 65 }
    for (let i = 0; i < 72; i++) tick(c, bend, { ...gas, turn: 1, drift: true }, version)
    tick(c, bend, gas, version)
    assert.equal(c.stock, version === 11 ? 3 : 2)
  }
})
test('braking or drifting stops a shot, straight slides fill reserve without an exit kick', () => {
  for (const action of ['brake', 'drift']) {
    const c = { ...start(), v: 61 }
    tick(c, straight, fire)
    tick(c, straight, { ...gas, [action]: true })
    assert(!c.nitroActive && !c.boost)
  }
  const c = { ...start(), v: 50 }
  for (let i = 0; i < 30; i++) tick(c, straight, { ...gas, turn: 1, drift: true })
  assert(c.reserve > 0 && !c.boost)
})
test('an early tap can be retried at either gold boundary, including while coasting', () => {
  for (const delay of [144, 300]) {
    const c = start()
    tick(c, straight, fire)
    for (let i = 1; i < delay; i++) tick(c, straight, i === 50 ? fire : gas)
    assert(!c.rehit)
    tick(c, straight, { ...fire, gas: false })
    assert(c.perfect && c.nitroActive)
    assert.equal(c.stock, 0)
    for (let i = 0; i < 1201; i++) tick(c, straight, gas)
    assert.equal(c.reserve, 0.35)
  }
})
test('manual nitro can take over after the initial automatic exit kick', () => {
  const c = { ...start(), v: 54, boost: 1.25 }
  tick(c, straight, fire)
  assert(c.nitroActive)
  assert.equal(c.stock, 0)
})
test('holding through exit lock fires once, then pays the perfect bonus on tick 1200', () => {
  const c = { ...start(), boost: 1.61, stock: 2 }
  for (let i = 0; i < 25; i++) tick(c, straight, fire)
  assert.equal(c.stock, 1)
  while (c.ticks - c.firedAt < 172) tick(c, straight, gas)
  tick(c, straight, fire)
  assert(c.perfect)
  for (let i = 174; i < 1200; i++) tick(c, straight, gas)
  assert(c.nitroActive)
  tick(c, straight, gas)
  assert.equal(c.nitroActive, false)
  assert.equal(c.reserve, 0.35)
})

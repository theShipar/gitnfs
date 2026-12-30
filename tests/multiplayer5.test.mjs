import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './socket-pair.mjs'
import { grid, MAX_PLAYERS, penetration, stepPair } from '../src/contact.ts'
import { Authority, PROTOCOL, result, unpackCar } from '../src/race.ts'
import { Prediction } from '../src/prediction.ts'
import { demo } from '../src/calendar.ts'
import { course } from '../src/course.ts'
import { HZ, idle } from '../src/drive.ts'
import { badgeColorFor, colorFor, hexFor, miniature } from '../src/livery.ts'

const track = course(demo())

test('livery provides distinct names, colors, badges and miniatures for all 5 seats', () => {
  assert.equal(MAX_PLAYERS, 5)
  const names = new Set()
  const colors = new Set()
  const badges = new Set()
  for (let seat = 0; seat < MAX_PLAYERS; seat++) {
    names.add(colorFor(seat))
    colors.add(hexFor(seat))
    badges.add(badgeColorFor(seat))
    const svg = miniature(seat)
    assert.ok(svg.includes('<svg') && svg.includes(hexFor(seat)))
  }
  assert.equal(names.size, 5)
  assert.equal(colors.size, 5)
  assert.equal(badges.size, 5)
})

test('5-player staggered starting grid has no overlapping cars and rotates on rematch', () => {
  const m0 = grid(0, 5)
  assert.equal(m0.cars.length, 5)
  for (let i = 0; i < 5; i++) {
    for (let j = i + 1; j < 5; j++) {
      assert.equal(penetration(track, m0.cars[i], m0.cars[j]), 0)
    }
  }
  const m1 = grid(1, 5)
  assert.notEqual(m0.cars[0].s === m1.cars[0].s && m0.cars[0].u === m1.cars[0].u, true)
})

test('5-player physics supports pairwise nitro knockdown among any seats', () => {
  const m = grid(0, 5)
  // Place seat 4 behind seat 2 on a straight; seats 0, 1, 3 further away.
  Object.assign(m.cars[0], { s: 120, u: -2, v: 40 })
  Object.assign(m.cars[1], { s: 100, u: 2, v: 40 })
  Object.assign(m.cars[2], { s: 46, u: 0, v: 22 })
  Object.assign(m.cars[3], { s: 80, u: -2, v: 40 })
  Object.assign(m.cars[4], { s: 40, u: 0, v: 48 })
  const inputs = [idle(), idle(), { ...idle(), gas: true }, idle(), { ...idle(), gas: true, nitro: true }]
  for (let i = 0; i < 18 && !m.cars[2].respawnAt; i++) stepPair(m, track, inputs)
  assert.equal(m.cars[4].respawnAt, 0)
  assert.equal(m.cars[4].knockdowns, 1)
  assert.equal(m.cars[2].respawnAt, m.cars[2].ticks + 5 * HZ)
  assert.equal(m.cars[0].respawnAt, 0)
  assert.equal(m.cars[1].respawnAt, 0)
  assert.equal(m.cars[3].respawnAt, 0)
})

test('room accepts up to 5 players, rejects 6th as full, and frees departed lobby seats', async (t) => {
  const { enter, open } = await fixture(t)
  const players = [await enter({ t: 'create', date: null })]
  assert.equal(players[0].seat.seat, 0)
  for (let i = 1; i < 5; i++) {
    const p = await enter({ t: 'join', id: players[0].seat.id })
    assert.equal(p.seat.seat, i)
    players.push(p)
  }
  // 6th player must be rejected with 'full'.
  const sixth = await open({ t: 'join', id: players[0].seat.id })
  const err = await sixth.get('error')
  assert.equal(err.why, 'full')

  // Seat 2 leaves in the lobby; a new player can join and reclaim seat 2.
  players[2].send({ t: 'leave' })
  await players[0].get('status', (m) => m.phase === 'lobby' && !m.connected[2])
  const replacement = await enter({ t: 'join', id: players[0].seat.id })
  assert.equal(replacement.seat.seat, 2)
})

test('5-player race relays inputs to all peers, runs in lockstep, and supports rematch', async (t) => {
  const { enter, start, driveTo, service, advance } = await fixture(t)
  const host = await enter({ t: 'create', date: null })
  const players = [host]
  for (let i = 1; i < 5; i++) {
    players.push(await enter({ t: 'join', id: host.seat.id }))
  }
  await start(players, 0)
  const room = service.pool.get(host.seat.id)
  assert.equal(room.phase, 'race')
  assert.equal(room.a.count, 5)

  // Drive 60 ticks with all 5 players holding throttle (code 23 = gas).
  await driveTo(60, players, 0, () => [23, 23, 23, 23, 23])
  for (let i = 0; i < 5; i++) {
    assert.ok(room.a.match.cars[i].s > -15, `car ${i} should have moved forward`)
  }
  // Every player should receive frame snapshots with all 5 cars.
  const frames = await Promise.all(players.map((p) => p.get('frame', (m) => m.tick >= 40)))
  for (const frame of frames) {
    assert.equal(frame.cars.length, 5)
    assert.equal(frame.active.filter(Boolean).length, 5)
  }

  // Test Prediction on seat 3 with the latest authoritative frame.
  const pred = new Prediction(track, 3, 0, 0, 5)
  pred.receive(frames[3])
  assert.equal(pred.rivals.length, 4)
  assert.equal(pred.rivals.map((r) => r.seat).join(','), '0,1,2,4')
  pred.drive(frames[3].tick * (1000 / HZ), () => idle, 0)
  assert.ok(Math.abs(pred.own.s - unpackCar(frames[3].cars[3]).s) < 0.05)

  // Force all 5 cars near the finish line with staggered finishes so we can test results & rematch.
  for (let i = 0; i < 5; i++) {
    room.a.match.cars[i].s = track.length - 10 - i * 4
    room.a.match.cars[i].v = 55
  }
  await driveTo(room.a.match.tick + 120, players, 0, () => [23, 23, 23, 23, 23])
  const res = await host.get('status', (m) => m.phase === 'result')
  assert.equal(res.outcome.why, 'finish')
  assert.equal(res.outcome.order.length, 5)
  assert.equal(res.outcome.winner, res.outcome.order[0])
  assert.ok(res.outcome.margin >= 0)

  // Seat 4 leaves on results screen; remaining 4 players can still rematch!
  players[4].send({ t: 'leave' })
  await host.get('status', (m) => m.phase === 'result' && !m.connected[4])
  const remaining = players.slice(0, 4)
  for (const p of remaining) {
    p.send({ t: 'prepared', tag: p.seat.tag, r: 0 })
    p.send({ t: 'again', r: 0 })
  }
  const rematchGrid = await host.get('status', (m) => m.phase === 'grid' && m.r === 1)
  assert.equal(rematchGrid.rematch, true)
  assert.equal(rematchGrid.active.filter(Boolean).length, 4)
  await advance(100)
})

test('mid-race disconnect in 5-player race retires only departed driver while others continue', async (t) => {
  const { enter, start, driveTo, service } = await fixture(t)
  const host = await enter({ t: 'create', date: null })
  const players = [host]
  for (let i = 1; i < 5; i++) {
    players.push(await enter({ t: 'join', id: host.seat.id }))
  }
  await start(players, 0)
  const room = service.pool.get(host.seat.id)
  await driveTo(24, players, 0, () => [23, 23, 23, 23, 23])

  // Seat 2 explicitly leaves mid-race.
  players[2].send({ t: 'leave' })
  const st = await host.get('status', (m) => m.phase === 'race' && !m.active[2])
  assert.equal(st.phase, 'race')
  assert.equal(st.active.filter(Boolean).length, 4)

  // Remaining 4 players finish the race normally.
  const activePlayers = [players[0], players[1], players[3], players[4]]
  for (const p of activePlayers) {
    const car = room.a.match.cars[p.seat.seat]
    car.s = track.length - 5
    car.v = 55
  }
  await driveTo(room.a.match.tick + 120, players, 0, () => [23, 23, 7, 23, 23])
  const done = await host.get('status', (m) => m.phase === 'result')
  assert.equal(done.outcome.why, 'finish')
  assert.equal(done.outcome.times[2], 0)
  assert.equal(done.outcome.order[4], 2)
  assert.ok(done.outcome.times[0] > 0)
  assert.ok(done.outcome.times[1] > 0)
  assert.ok(done.outcome.times[3] > 0)
  assert.ok(done.outcome.times[4] > 0)
})

test('Authority and result handle 3-player races cleanly', () => {
  const auth = new Authority(track, 0, 3)
  assert.equal(auth.count, 3)
  assert.equal(auth.match.cars.length, 3)
  auth.match.cars[0].finish = 91000
  auth.match.cars[1].finish = 89500
  auth.match.cars[2].finish = 92400
  const out = result(auth.match)
  assert.deepEqual(out.order, [1, 0, 2])
  assert.equal(out.winner, 1)
  assert.equal(out.margin, 1500)
})

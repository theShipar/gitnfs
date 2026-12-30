import { invite } from './invite.mjs'
import { acceptsSocket } from './hosting.mjs'
import { randomBytes, randomInt } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { course } from '../src/course.ts'
import {
  Authority,
  CHECK_LIGHTS,
  COMMIT_START,
  MAX_PLAYERS,
  PROTOCOL,
  RACE_LIMIT,
  TICK_MS,
  REJOIN,
  raceYear,
  result,
  signature,
} from '../src/race.ts'

const key = () => randomBytes(24).toString('base64url')
const token = /^[A-Za-z0-9_-]{32}$/
const second = 1000,
  minute = 60000
// Stop accepting starts early enough for the full countdown, four minutes
// of driving and the input buffer, even for repeated rematches.
const lifetime = 35 * minute
const lastStart = lifetime - (RACE_LIMIT * TICK_MS + 14 * second)
const empty = () => Array(MAX_PLAYERS).fill(false)
const nulls = () => Array(MAX_PLAYERS).fill(null)
const send = (s, m, volatile = false) => {
  if (s?.readyState !== WebSocket.OPEN) return
  if (s.bufferedAmount > 256 * 1024) return s.terminate()
  if (volatile && s.bufferedAmount > 12 * 1024) return
  s.send(JSON.stringify(m))
}
function reject(s, why) {
  send(s, { t: 'error', why })
  s.close(1008)
}
function all(r, m, volatile = false) {
  for (const s of r.clients) send(s, m, volatile)
}
function activeArmed(r) {
  let any = false
  for (let i = 0; i < MAX_PLAYERS; i++) {
    if (!r.active[i]) continue
    any = true
    if (!r.lit[i]) return false
  }
  return any
}
function status(r, now) {
  all(r, {
    t: 'status',
    r: r.a.round,
    now,
    phase: r.phase,
    rematch: r.rematch,
    maxPlayers: MAX_PLAYERS,
    active: r.phase === 'lobby' ? r.keys.map(Boolean) : r.active,
    armed: activeArmed(r),
    connected: r.clients.map(Boolean),
    prepared: r.prepared,
    ready: r.ready,
    again: r.again,
    launch: r.launch,
    duration: r.duration,
    outcome: r.outcome,
  })
}
function snapshot(r, now, critical = false) {
  r.previous = r.a.match.tick
  all(r, r.a.frame(now), !critical)
}
function launch(r, now, rematch = false) {
  // Interrupted countdowns also advance the packet epoch. Only a second
  // race after a result is a rematch, even if its countdown gets reset.
  if (rematch) r.rematch = true
  r.expires = r.created + lifetime
  r.phase = 'grid'
  r.lit = empty()
  r.retired = empty()
  const activeMask = r.clients.map(Boolean)
  const count = Math.max(2, activeMask.lastIndexOf(true) + 1)
  r.active = activeMask
  r.duration = randomInt(9230, 11041)
  // A rematch reuses the pinned track. Cut straight to the approach,
  // leaving the complete five-light sequence and random hold intact.
  r.launch = now + r.duration + 600 - (rematch ? 4600 : 0)
  r.previous = -1
  r.outcome = undefined
  r.again = empty()
  r.a = new Authority(r.a.track, rematch ? r.a.round + 1 : r.a.round, count, activeMask.slice(0, count))
  status(r, now)
  snapshot(r, now, true)
}
function resetStart(r, now) {
  // Change the packet epoch, keeping the lanes. Only a completed
  // rematch offer rotates the cars, never an interrupted countdown.
  r.a = new Authority(r.a.track, r.a.round + 2, 2)
  r.lit = empty()
  r.prepared = empty()
  r.duration = r.launch = 0
  r.ready = empty()
  r.active = r.keys.map(Boolean)
  r.phase = 'lobby'
  r.expires = Math.min(r.created + lastStart, now + 15 * minute)
  status(r, now)
}

export function installRaces(server, options = {}) {
  const now = options.now ?? (() => performance.now())
  const pool = new Map(),
    rates = new Map()
  const bus = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 16384 })
  const stats = { maxBehind: 0, maxQueue: 0, ticks: 0 }
  const grace = options.grace ?? REJOIN
  let timer,
    cadence = 0
  function schedule(ms) {
    if (cadence === ms) return
    cadence = ms
    clearInterval(timer)
    if (ms) timer = setInterval(pump, ms).unref()
  }
  function complete(r, outcome, time) {
    if (r.phase === 'result') return
    r.phase = 'result'
    r.outcome = outcome
    r.expires = Math.min(r.created + lastStart, time + 4 * minute)
    snapshot(r, time, true)
    status(r, time)
    if (options.trace) {
      options.trace({ v: PROTOCOL, track: r.data, r: r.a.round, inputs: r.tape, outcome })
      r.tape = []
    }
  }
  function close(r, reason, left) {
    if (!pool.delete(r.id)) return
    if (left !== undefined && r.phase === 'race')
      complete(r, result(r.a.match, 'left', left, r.a.participants), now())
    for (const client of r.clients)
      if (client) {
        send(client, { t: 'error', why: reason })
        client.close(1000)
      }
  }
  function tryRematch(r, time) {
    if (r.phase !== 'result') return false
    const connected = []
    for (let i = 0; i < MAX_PLAYERS; i++) if (r.clients[i]) connected.push(i)
    if (connected.length >= 2 && connected.every((i) => r.prepared[i] && r.again[i])) {
      r.ready = empty()
      for (const i of connected) r.ready[i] = true
      launch(r, time, true)
      return true
    }
    return false
  }
  function depart(r, seat) {
    const time = now()
    if (r.phase === 'lobby') {
      if (seat === 0) return close(r, 'left', seat)
      const client = r.clients[seat]
      r.clients[seat] = r.keys[seat] = r.missing[seat] = null
      r.prepared[seat] = r.ready[seat] = r.again[seat] = false
      r.active = r.keys.map(Boolean)
      client?.close(1000)
      status(r, time)
      return
    }
    if (r.phase === 'grid') {
      if (seat === 0) return close(r, 'left', seat)
      const client = r.clients[seat]
      r.clients[seat] = r.keys[seat] = r.missing[seat] = null
      r.prepared[seat] = r.ready[seat] = r.again[seat] = false
      client?.close(1000)
      resetStart(r, time)
      return
    }
    if (r.phase === 'result') {
      const client = r.clients[seat]
      r.clients[seat] = r.keys[seat] = r.missing[seat] = null
      r.prepared[seat] = r.ready[seat] = r.again[seat] = false
      client?.close(1000)
      const remaining = r.clients.filter(Boolean).length
      if (remaining < 2) return close(r, 'left')
      if (!tryRematch(r, time)) status(r, time)
      return
    }
    // In-race departure.
    const car = r.a.match.cars[seat]
    if (car?.finish) {
      // A finished driver leaving must not turn others' laps into DNFs.
      const client = r.clients[seat]
      r.clients[seat] = r.keys[seat] = r.missing[seat] = null
      r.retired[seat] = true
      client?.close(1000)
      if (!r.clients.some(Boolean)) return close(r, 'left')
      status(r, time)
      return
    }
    let otherActive = 0
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (i !== seat && r.active[i] && r.clients[i]) otherActive++
    }
    if (otherActive < 2) return close(r, 'left', seat)
    // 2+ active drivers remain in this race: retire only the departed seat.
    const client = r.clients[seat]
    r.clients[seat] = r.keys[seat] = r.missing[seat] = null
    r.retired[seat] = true
    r.active[seat] = false
    r.a.retire(seat)
    client?.close(1000)
    status(r, time)
    snapshot(r, time, true)
  }
  function pump() {
    const time = now()
    let driving = false
    for (const r of pool.values()) {
      if (time >= r.expires) {
        close(r, 'expired')
        continue
      }
      const missing = r.missing.findIndex((t, i) => {
        if (t === null) return false
        // A phone can suspend the host as soon as they copy the invite.
        // Keep an acknowledged link until its original lobby deadline.
        // Explicit Leave and the in-race grace period are unaffected.
        if (r.phase === 'lobby' && i === 0 && r.offered) return false
        return time - t > (r.phase === 'lobby' ? Math.max(grace, 45000) : grace)
      })
      if (missing >= 0) {
        depart(r, missing)
        continue
      }
      // A background tab or a blocked renderer may still have a healthy
      // socket. No seat can leave until all active seats drew the full red grid.
      if (r.phase === 'grid' && time >= r.launch - COMMIT_START && !activeArmed(r)) {
        resetStart(r, time)
        continue
      }
      if (r.phase === 'grid' && time >= r.launch) {
        r.phase = 'race'
        status(r, time)
      }
      if (r.phase === 'grid' || r.phase === 'race') driving = true
      if (r.phase !== 'race') continue
      const to = r.a.target(time - r.launch)
      const start = r.a.match.tick
      if (to <= start) continue
      stats.maxBehind = Math.max(stats.maxBehind, to - start)
      const event = r.a.match.touch
      const first = r.a.firstFinish
      const outcome = r.a.advance(
        to,
        options.trace ? (value) => r.tape.push(value) : undefined,
        to > start + 1 ? () => snapshot(r, time, true) : undefined,
      )
      stats.ticks += r.a.match.tick - start
      if (outcome) {
        complete(r, outcome, time)
        if (r.clients.filter(Boolean).length < 2) close(r, 'left')
      } else if (
        (event !== r.a.match.touch && r.a.match.touch?.tick === r.a.match.tick) ||
        first !== r.a.firstFinish
      )
        snapshot(r, time, true)
      else if (r.a.match.tick - r.previous >= 5) snapshot(r, time)
    }
    for (const s of bus.clients) {
      if (time - s.heard > (s.joined ? 8500 : 6500)) s.terminate()
    }
    // The lobby and results need only a watchdog. Resume the physics
    // cadence during the countdown, well before the first moving tick.
    schedule(driving ? 8 : pool.size || bus.clients.size ? 250 : 0)
  }
  bus.on('connection', (s, ip) => {
    let r, seat
    let count = 0,
      since = now()
    s.heard = since
    s.on('error', () => s.terminate())
    if (!cadence) schedule(250)
    s.on('close', () => {
      if (!r || r.clients[seat] !== s || !pool.has(r.id)) return
      const time = now()
      r.clients[seat] = null
      r.missing[seat] = time
      r.prepared[seat] = r.ready[seat] = r.again[seat] = false
      if (r.phase === 'grid' && time < r.launch) resetStart(r, time)
      else status(r, time)
    })
    function enter(m, time) {
      if (m.v !== PROTOCOL) return reject(s, 'version')
      if (m.t === 'create') {
        const entry = rates.get(ip)
        if (pool.size >= (options.limit ?? 64) || (entry && entry.count >= 24 && time < entry.until))
          return reject(s, 'busy')
        if (!entry || time >= entry.until) {
          if (rates.size >= 1024) rates.delete(rates.keys().next().value)
          rates.set(ip, { count: 1, until: time + minute })
        } else entry.count++
        let track
        try {
          track = course(raceYear(m.date))
        } catch {
          return reject(s, 'calendar')
        }
        const keys = nulls()
        keys[0] = key()
        const clients = nulls()
        clients[0] = s
        const active = empty()
        active[0] = true
        r = {
          id: invite(key()),
          keys,
          clients,
          active,
          retired: empty(),
          offered: false,
          missing: nulls(),
          created: time,
          expires: time + (options.lobby ?? 15 * minute),
          phase: 'lobby',
          lit: empty(),
          duration: 0,
          launch: 0,
          previous: -1,
          prepared: empty(),
          ready: empty(),
          again: empty(),
          tag: signature(track),
          data: m.date === null ? null : track.cal.data,
          a: new Authority(track, 0, 2),
          tape: options.trace ? [] : null,
        }
        pool.set(r.id, r)
        seat = 0
      } else if (m.t === 'join') {
        if (typeof m.id !== 'string' || !token.test(m.id)) return reject(s, 'expired')
        const room = pool.get(m.id)
        if (!room || time >= room.expires) return reject(s, 'expired')
        if (m.ticket !== undefined) {
          if (typeof m.ticket !== 'string' || !token.test(m.ticket) || !room.keys.includes(m.ticket))
            return reject(s, 'seat')
          seat = room.keys.indexOf(m.ticket)
        } else {
          if (room.phase !== 'lobby') return reject(s, 'full')
          const openSeat = room.keys.findIndex((k, i) => i > 0 && k === null)
          if (openSeat < 0) return reject(s, 'full')
          seat = openSeat
          room.keys[seat] = key()
          room.active[seat] = true
        }
        r = room
        const former = r.clients[seat]
        r.clients[seat] = s
        r.missing[seat] = null
        if (former) reject(former, 'replaced')
        if (r.phase === 'grid' && time < r.launch) resetStart(r, time)
        // Refresh always replaces the old tab's vote and readiness.
        r.prepared[seat] = r.ready[seat] = r.again[seat] = false
      } else return reject(s, 'bad')
      s.joined = true
      send(s, {
        t: 'seat',
        id: r.id,
        ticket: r.keys[seat],
        seat,
        date: r.data,
        tag: r.tag,
        now: now(),
        r: r.a.round,
        seq: r.a.seq(seat),
      })
      status(r, now())
      if (r.phase !== 'lobby') send(s, r.a.frame(now()))
    }

    s.on('message', (bytes, binary) => {
      const time = now()
      if (s.readyState !== WebSocket.OPEN) return
      if (time - since >= second) {
        count = 0
        since = time
      }
      if (binary || ++count > 50 || (r && bytes.length > 1280)) return reject(s, 'bad')
      let m
      try {
        m = JSON.parse(bytes.toString())
      } catch {
        return reject(s, 'bad')
      }
      if (!m || typeof m.t !== 'string') return reject(s, 'bad')
      s.heard = time
      if (!r) return enter(m, time)
      if (!pool.has(r.id) || r.clients[seat] !== s) return
      if (time >= r.expires) return close(r, 'expired')
      if (seat === 0 && r.phase === 'lobby' && (m.t === 'ping' || m.t === 'prepared')) r.offered = true
      if (m.t === 'ping' && Number.isFinite(m.stamp))
        return send(s, { t: 'pong', stamp: m.stamp, now: time })
      if (m.t === 'leave') return depart(r, seat)
      if (m.r !== r.a.round) return
      switch (m.t) {
        case 'prepared':
        case 'ready': {
          if (m.tag !== r.tag) return reject(s, 'version')
          if (r.phase === 'grid' || (r.phase !== 'lobby' && m.t === 'ready')) return
          if (m.t === 'prepared') r.prepared[seat] = true
          if (m.t === 'ready' && r.prepared[seat] && r.phase === 'lobby') r.ready[seat] = true
          const occupied = []
          for (let i = 0; i < MAX_PLAYERS; i++) if (r.keys[i] !== null) occupied.push(i)
          if (
            r.phase === 'lobby' &&
            r.clients[0] &&
            occupied.length >= 2 &&
            occupied.every((i) => r.clients[i] && r.prepared[i] && r.ready[i])
          ) {
            launch(r, time)
          } else status(r, time)
          break
        }
        case 'lit': {
          const remaining = r.launch - time
          if (
            r.phase !== 'grid' ||
            !r.active[seat] ||
            remaining > CHECK_LIGHTS + 300 ||
            remaining < COMMIT_START ||
            r.lit[seat]
          )
            return
          r.lit[seat] = true
          if (activeArmed(r)) status(r, time)
          break
        }
        case 'wait':
          r.ready[seat] = false
          r.again[seat] = false
          if (r.phase === 'grid' && time < r.launch) resetStart(r, time)
          else status(r, time)
          break
        case 'again':
          if (r.phase !== 'result' || !r.prepared[seat]) return
          r.again[seat] = true
          if (!tryRematch(r, time)) status(r, time)
          break
        case 'i': {
          if (r.phase !== 'race' && r.phase !== 'grid') return
          const commands = r.a.accept(seat, m.commands, time - r.launch)
          if (!commands) return reject(s, 'bad')
          if (!commands.length) return
          stats.maxQueue = Math.max(stats.maxQueue, r.a.queue[seat].length)
          for (let i = 0; i < MAX_PLAYERS; i++) {
            if (i !== seat && r.clients[i])
              send(r.clients[i], { t: 'input', r: r.a.round, seat, commands }, true)
          }
          break
        }
        default:
          reject(s, 'bad')
      }
    })
  })
  const upgrade = (req, sock, head) => {
    if (req.url !== '/api/race' || !acceptsSocket(req.headers) || bus.clients.size >= 320)
      return sock.destroy()
    const ip = (process.env.GP_ALLOWED_ORIGIN && req.headers['x-real-ip']) || req.socket.remoteAddress
    bus.handleUpgrade(req, sock, head, (s) => bus.emit('connection', s, ip))
  }
  server.on('close', () => {
    schedule(0)
    for (const s of bus.clients) s.terminate()
    pool.clear()
    rates.clear()
    bus.close()
  })
  return { upgrade, pool, bus, stats, pump }
}

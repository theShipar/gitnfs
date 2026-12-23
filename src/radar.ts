import { BLOCK, HALF, offset, type Course } from './course.ts'
import { bodyYaw, type Car } from './drive.ts'
import { clamp } from './calendar.ts'

export type Marker = { s: number; u?: number; color: string; name: string; delta: number }
type XY = [number, number]
// A second, elevated perspective camera in track coordinates. Draw the
// low-poly district back to front and lay the navigation ribbon over it.
export function radar(g: CanvasRenderingContext2D, t: Course, c: Car, field: Marker[], radius: number) {
  g.save()
  g.scale(radius / 100, radius / 100)
  // A heading blended from two chords keeps the view looking into bends
  // without coupling it to steering, body slip or the frame rate.
  const origin = t.at(c.s),
    near = t.at(c.s + 65),
    far = t.at(c.s + 230)
  const yaw =
    0.48 * origin.yaw +
    0.32 * Math.atan2(near.z - origin.z, near.x - origin.x) +
    0.2 * Math.atan2(far.z - origin.z, far.x - origin.x)
  const co = Math.cos(yaw),
    si = Math.sin(yaw)
  const local = (x: number, z: number): XY => [
    (z - origin.z) * co - (x - origin.x) * si,
    (x - origin.x) * co + (z - origin.z) * si,
  ]
  // Same pinhole projection for every layer. Flatten road elevation to
  // parcel level so ramps don't change the plan-view clearance.
  const scale = (v: number, h = 0) => 270 / Math.max(125, 310 + 0.6 * v - 0.8 * h)
  const project = (x: number, z: number, h = 0): XY => {
    const [u, v] = local(x, z),
      k = scale(v, h)
    return [u * k, 46 - (0.8 * v + 0.6 * h) * k]
  }
  const road = (s: number, u = 0): XY => {
    const p = offset(t.at(s), u)
    return project(p.x, p.z)
  }
  const polygon = (pts: XY[], color: string) => {
    g.beginPath()
    for (const pt of pts) g.lineTo(...pt)
    g.closePath()
    g.fillStyle = color
    g.fill()
  }
  const frame: XY[] = [
    [-89, 91],
    [-67, -60],
    [-47, -90],
    [60, -94],
    [84, -62],
    [76, 70],
    [22, 91],
  ]
  polygon(
    [
      [-96, 98],
      [-73, -60],
      [-80, -21],
      [-46, -99],
      [80, -96],
      [73, -78],
      [99, -88],
      [81, 63],
      [96, 46],
      [67, 90],
      [-48, 101],
    ],
    '#ff1267',
  )
  polygon(
    [
      [-95, 57],
      [-68, -82],
      [-75, 3],
    ],
    '#edff18',
  )
  polygon(
    [
      [79, 48],
      [97, -41],
      [84, -17],
    ],
    '#edff18',
  )
  for (let i = 0; i < 39; i++) {
    g.fillStyle = i % 4 ? '#ff1267' : '#fbf5ff'
    g.fillRect(-91 + ((i * 17) % 36), -58 + ((i * 7) % 150), 1 + (i % 4), 2)
  }
  g.save()
  polygon(frame, '#0d0620')
  g.lineWidth = 8
  g.strokeStyle = '#10091d'
  g.stroke()
  g.lineWidth = 2
  g.strokeStyle = '#ac9bff'
  g.stroke()
  g.clip()
  // Map the four screen corners back onto the ground to bound the
  // visible parcels. Their centres use the same BLOCK grid as course.ts.
  g.fillStyle = '#211638'
  g.fillRect(-100, -100, 200, 200)
  const ground: XY[] = []
  for (const y of [-100, 100])
    for (const x of [-100, 100]) {
      const v = ((46 - y) * 310) / (216 - 0.6 * (46 - y)),
        u = x / scale(v)
      ground.push([origin.x + v * co - u * si, origin.z + v * si + u * co])
    }
  const xs = ground.map((p) => Math.round(p[0] / BLOCK)),
    zs = ground.map((p) => Math.round(p[1] / BLOCK))
  const roofs = ['#382956', '#453466', '#362c59', '#30274e']
  g.lineWidth = 0.65
  g.strokeStyle = '#635182'
  const r = BLOCK / 2 - 2
  for (let i = Math.min(...xs); i <= Math.max(...xs); i++)
    for (let j = Math.min(...zs); j <= Math.max(...zs); j++) {
      const x = i * BLOCK,
        z = j * BLOCK
      polygon(
        [project(x - r, z - r), project(x + r, z - r), project(x + r, z + r), project(x - r, z + r)],
        roofs[(i * 17 + j * 31) & 3],
      )
      g.stroke()
    }
  const blocks = []
  for (const b of t.towers) {
    const [u, v] = local(b.x, b.z)
    if (v < -150 || v > 440 || Math.abs(u) > 185 + v * 0.25) continue
    blocks.push({ b, v })
  }
  blocks.sort((a, b) => b.v - a.v)
  for (const { b } of blocks) {
    const h = Math.min(17, b.h * 0.18)
    const base: XY[] = [],
      top: XY[] = []
    for (const [a, d] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const x = b.x + a * b.dx,
        z = b.z + d * b.dz
      base.push(project(x, z))
      top.push(project(x, z, h))
    }
    for (let j = 0; j < 4; j++) {
      const n = (j + 1) % 4
      if (base[j][0] < base[n][0]) continue
      polygon([base[j], base[n], top[n], top[j]], j % 2 ? '#32204c' : '#18112d')
    }
    polygon(top, ['#282440', '#39325e', '#47437b', '#395680', '#326c83'][b.d.level])
    g.lineWidth = 0.8
    g.strokeStyle = b.d.level > 3 ? '#52e5ea' : '#8273b1'
    g.stroke()
  }
  const end = Math.min(t.length, c.s + 560)
  const route = (from: number, to: number, width: number, color: string) => {
    const left: XY[] = [],
      right: XY[] = []
    for (let s = from; ; s = Math.min(to, s + 3)) {
      const p = t.at(s)
      for (const sign of [-1, 1]) {
        const edge = offset(p, sign * width)
        const side = sign < 0 ? left : right
        side.push(project(edge.x, edge.z))
      }
      if (s >= to) break
    }
    polygon(left.concat(right.reverse()), color)
  }
  g.fillStyle = '#10092345'
  g.fillRect(-100, -100, 200, 200)
  const start = c.s - 160
  route(start, end, HALF + 2, '#09061c')
  route(start, end, HALF, '#9481c0')
  route(start, end, HALF - 1.6, '#342955')
  route(c.s, end, HALF, '#4be4ff')
  route(c.s, end, HALF - 1.8, '#12304d')
  route(c.s, end, 2.25, '#edffff')
  const [px, py] = road(c.s, c.u)
  const occupied: XY[] = [[px, py]]
  if (end === t.length) {
    const [x, y] = road(end)
    const flagY = Math.min(y, py - 25)
    if (flagY < y) {
      g.strokeStyle = '#fff'
      g.lineWidth = 1.5
      g.beginPath()
      g.moveTo(x, flagY)
      g.lineTo(x, y)
      g.stroke()
    }
    occupied.push([x, flagY])
    g.fillStyle = '#09061c'
    g.fillRect(x - 11, flagY - 8, 22, 16)
    for (let j = 0; j < 15; j++) {
      g.fillStyle = j % 2 ? '#110d29' : '#ffffff'
      g.fillRect(x - 10 + (j % 5) * 4, flagY - 6 + Math.floor(j / 5) * 4, 4, 4)
    }
  }
  // Fit the marker inside every edge of the convex aperture, leaving
  // the actual world position as its anchor when the pack is crowded.
  const inside = (x: number, y: number, r: number) =>
    frame.every(([a, b], i) => {
      const [d, e] = frame[(i + 1) % frame.length]
      return (d - a) * (y - b) - (e - b) * (x - a) > r * Math.hypot(d - a, e - b)
    })
  const nearby = field
    .filter((m) => m.s >= c.s - 60 && m.s <= end)
    .sort((a, b) => Math.abs(a.s - c.s) - Math.abs(b.s - c.s))
  for (const m of nearby) {
    const direction = m.s >= c.s ? 1 : -1
    const sign = (m.u ?? 0) < c.u ? -1 : 1
    const [ax, ay] = road(m.s, m.u ?? 0)
    const r = clamp(3.6 + (ay - 46) * 0.012, 2, 4)
    for (let i = 0; i < 40; i++) {
      const lane = [0, 6, -6, 11, -11][i % 5]
      const along = m.s + direction * Math.floor(i / 5) * 8
      const [x, y] = road(Math.min(end, along), lane ? lane * sign : (m.u ?? 0))
      if (!inside(x, y, r + 1)) continue
      if (
        occupied.some(
          ([a, b], i) => Math.hypot(x - a, y - b) < (i === 0 || (i === 1 && end === t.length) ? 16 : 10.5),
        )
      )
        continue
      if (Math.hypot(x - ax, y - ay) > r) {
        g.strokeStyle = m.color
        g.lineWidth = 0.85
        g.beginPath()
        g.moveTo(ax, ay)
        g.lineTo(x, y)
        g.stroke()
      }
      occupied.push([x, y])
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fillStyle = m.color
      g.fill()
      g.strokeStyle = '#080519'
      g.lineWidth = 1.6
      g.stroke()
      break
    }
  }
  g.lineJoin = 'round'
  const angle = origin.yaw + bodyYaw(c)
  const player = offset(origin, c.u)
  const [fx, fy] = project(player.x + Math.cos(angle), player.z + Math.sin(angle))
  const heading = Math.atan2(fx - px, py - fy)
  const arrow = (u: number, v: number): XY => [
    px + u * Math.cos(heading) + v * Math.sin(heading),
    py + u * Math.sin(heading) - v * Math.cos(heading),
  ]
  const corners = [arrow(0, 11), arrow(8, -8), arrow(0, -4), arrow(-8, -8)]
  polygon(
    corners.map(([x, y]): XY => [x, y + 4]),
    '#e6751d',
  )
  polygon(corners, '#fcff2e')
  g.lineWidth = 2.6
  g.strokeStyle = '#070416'
  g.stroke()
  g.restore()
  g.fillStyle = '#ff1267'
  g.fillRect(-65, 94, 125 * clamp(c.s / t.length), 2)
  g.restore()
}

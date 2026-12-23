import * as T from 'three'
import type { Course } from './course.ts'
import { MeshBuilder } from './mesh.ts'
import { smooth } from './calendar.ts'

// Lobed fabric gores, suspension cables, throat and basket in one draw per balloon.
function envelope(a: number, b: number) {
  const m = new MeshBuilder()
  const rings = [
    [0, 2],
    [2, 2.3],
    [6, 5.8],
    [11, 9.4],
    [16, 11.3],
    [20, 11.6],
    [24, 10.8],
    [27, 9],
    [29, 6.4],
    [30, 3],
    [30.2, 0],
  ]
  const pt = (i: number, j: number) => {
    const [y, r] = rings[j],
      theta = (i * Math.PI) / 24,
      radius = r * (i % 2 ? 1 : 0.957)
    return { x: Math.cos(theta) * radius, y, z: Math.sin(theta) * radius }
  }
  for (let i = 0; i < 48; i++) {
    for (let j = 0; j < rings.length - 1; j++) {
      const stripe = Math.floor(i / 2)
      const color =
        j === 0 || j === 8
          ? 0x1a102b
          : j === 2 || j === 6
            ? stripe % 2
              ? 0xfff7b3
              : a
            : stripe % 3 === 0
              ? b
              : a
      m.material(color).face(pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j))
    }
    if (i % 6 === 0) {
      const p = pt(i, 0)
      m.material(0x221632).beam(p, { x: p.x * 0.52, y: -4, z: p.z * 0.52 }, 0.065, 4)
    }
  }
  m.material(0x261529).box({ x: 0, y: -4.9, z: 0 }, 2.6, 2.1, 2.6)
  m.material(0xffb04f).box({ x: 0, y: -4, z: 0 }, 2.8, 0.35, 2.8)
  m.material(0xffef8b).beam({ x: 0, y: -2, z: 0 }, { x: 0, y: 1, z: 0 }, 0.27, 6, 1.25)
  const balloon = m.mesh(
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.83 }),
  )
  balloon.userData.horizon = true
  return balloon
}
export function balloons(t: Course, scene: T.Group) {
  const list = Array.from({ length: 8 }, (_, i) => {
    const s = 255 + (i * (t.length - 390)) / 7,
      p = t.at(s)
    const mesh = envelope([0xff2267, 0x15cce9, 0xffab24][i % 3], i % 2 ? 0x442178 : 0x211536)
    scene.add(mesh)
    return { mesh, s, p }
  })
  return (s: number, time: number, f: number) => {
    list.forEach(({ mesh, s: station, p }, i) => {
      mesh.visible = f > 0.8 && station > s - 160 && station < s + 1300
      if (!mesh.visible) return
      const theta = time * 0.21 + 2.1 * i
      mesh.position.set(
        p.x + Math.sin(theta * 0.34) * 9,
        p.y + 59 + (i % 3) * 14 + 3 * Math.sin(theta),
        p.z + (i % 2 ? 1 : -1) * (12 + 7 * Math.sin(theta * 0.43)),
      )
      mesh.rotation.set(0.055 * Math.sin(theta), theta * 0.27, 0.037 * Math.cos(theta))
      mesh.scale.setScalar(smooth(0.8, 1, f) * (0.87 + 0.12 * (i % 3)))
    })
  }
}

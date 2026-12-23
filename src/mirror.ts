import * as T from 'three'
import { clamp, smooth } from './calendar.ts'
import type { World } from './world.ts'
import { offset } from './course.ts'
import { bodyYaw, type Car } from './drive.ts'
import type { Ghost } from './car.ts'

// Leave the clock and pause button in place. On a narrow phone the
// mirror sits between them, in the space normally used for the next turn.
export function mirrorBox(W: number, H: number) {
  const pad = clamp(W * 0.028, 14, 50)
  const ui = clamp(Math.min(W / 1280, H / 810), 0.75, 1.45)
  const font = clamp(41 * ui, W < 690 ? 26 : 34, 58)
  const left = Math.ceil(pad + font * 3.96 + 29)
  const right = Math.floor(W - pad - 54)
  const w = Math.min(right - left, Math.round(clamp(W * 0.34, 186, 465)))
  const x = Math.max(left, Math.round((W - w) / 2))
  const h = Math.round(clamp(w / 3.72, 38, Math.max(38, H * 0.12)))
  return { x, y: Math.round(pad - 1), w, h }
}
export type MirrorBox = ReturnType<typeof mirrorBox>

// Shared contour for the camera aperture and the HUD bezel.
export const aperture = [
  [0.035, 0.05],
  [0.22, 0.01],
  [0.78, 0.01],
  [0.965, 0.05],
  [0.993, 0.12],
  [1, 0.24],
  [0.963, 0.77],
  [0.939, 0.91],
  [0.9, 0.96],
  [0.57, 0.96],
  [0.53, 1],
  [0.47, 1],
  [0.43, 0.96],
  [0.1, 0.96],
  [0.061, 0.91],
  [0.037, 0.77],
  [0, 0.24],
  [0.007, 0.12],
]
function glass() {
  const geo = new T.BufferGeometry()
  const pts = [[0.5, 0.5], ...aperture]
  geo.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      pts.flatMap(([u, v]) => [2 * u - 1, 1 - 2 * v, 0]),
      3,
    ),
  )
  geo.setAttribute(
    'uv',
    new T.Float32BufferAttribute(
      pts.flatMap(([u, v]) => [u, 1 - v]),
      2,
    ),
  )
  geo.setIndex(aperture.flatMap((_, i) => [0, ((i + 1) % aperture.length) + 1, i + 1]))
  return geo
}
// One small rear-facing pass reuses the scene and its shadow map. No
// duplicate world, readback to the CPU, or second sea reflection.
export function createMirror() {
  const rear = new T.PerspectiveCamera(30, 4, 0.12, 11000)
  const image = new T.WebGLRenderTarget(2, 2)
  image.texture.repeat.x = -1
  image.texture.offset.x = 1
  const raw = new T.Camera()
  const panel = new T.Mesh(
    glass(),
    new T.MeshBasicMaterial({ map: image.texture, depthTest: false, depthWrite: false }),
  )
  panel.frustumCulled = false
  return function draw(world: World, c: Car, ghost: Ghost | undefined, steady: boolean) {
    const { W, H, renderer, cars, track, lens } = world
    const box = mirrorBox(W, H)
    const { x, y, w, h } = box
    if (w < 72) return
    const scale = Math.min(2, (renderer.domElement.width / W) * 1.45)
    image.setSize(Math.round(w * scale), Math.round(h * scale))
    rear.aspect = w / h
    rear.fov = (360 / Math.PI) * Math.atan(1.02 / rear.aspect)
    rear.updateProjectionMatrix()
    const p = track.at(c.s)
    const yaw = steady ? 0 : bodyYaw(c) * (c.v < 0 ? 1 : 0.34)
    const pos = offset(p, c.u - 0.6 * Math.sin(yaw), 1.42, -0.6)
    const look = offset(p, c.u - 12.6 * Math.sin(yaw), 0.12, -12.6)
    rear.position.copy(pos)
    rear.lookAt(look.x, look.y, look.z)
    if (!steady) rear.rotateZ(Math.atan(p.bank))
    const visible = cars.vehicle.visible
    const clear = renderer.autoClear
    const rival = cars.ghost.visible
    const opacity = cars.ghostOpacity.value
    const smoke = world.fx.pointHeight
    const height = smoke.value
    try {
      cars.vehicle.visible = false
      // Chase view fades a ghost immediately behind the driver. In the
      // mirror it is the subject. Both passes share its actual pose.
      const gap = ghost ? c.s - ghost.s : 0
      cars.ghost.visible = gap > 0 && gap < 260
      cars.ghostOpacity.value = 0.88 * smooth(0, 2.4, gap)
      smoke.value = image.height * 0.76
      lens.linear.value = 1
      world.ocean.draw(renderer, world.scene, rear, false, image)
      renderer.setRenderTarget(null)
      renderer.autoClear = false
      panel.position.set((2 * x + w) / W - 1, 1 - (2 * y + h) / H, 0)
      panel.scale.set(w / W, h / H, 1)
      renderer.render(panel, raw)
    } finally {
      renderer.setRenderTarget(null)
      lens.linear.value = 0
      renderer.autoClear = clear
      cars.vehicle.visible = visible
      cars.ghost.visible = rival
      cars.ghostOpacity.value = opacity
      smoke.value = height
    }
    return box
  }
}

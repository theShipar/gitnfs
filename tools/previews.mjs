// Render small silent menu loops using the game renderer on npm run dev.
import { browser, base } from './browser.mjs'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const b = await browser()
try {
  const page = await b.newPage({ viewport: { width: 384, height: 384 } })
  await page.goto(base)
  await page.waitForFunction(() => window.gp?.view === 'home')
  await page.evaluate(async () => {
    await gp.assets
    gp.freeze()
  })
  await page.click('[data-do=example]')
  await page.waitForFunction(() => gp.view === 'race')
  await page.evaluate(() => gp.advance(gp.gridTicks))
  for (const [mode, count, start] of [
    ['solo', 0, 310],
    ['grid', 7, 0],
    ['online', 1, 710],
  ]) {
    const frames = await page.evaluate(
      async ({ count, start }) => {
        const { world: w, track: t } = gp
        const { grid } = await import('/src/pack.ts')
        const { start: car } = await import('/src/drive.ts')
        const { offset } = await import('/src/course.ts')
        w.pack = grid().slice(0, count)
        w.night = count === 1
        const images = []
        for (let i = 0; i < 96; i++) {
          const a = (2 * Math.PI * i) / 96
          const s = start + i * 2.3
          const c = {
            ...car(),
            ticks: 600 + i * 5,
            v: 55,
            dist: s,
            s,
            u: count === 1 ? -1.5 : Math.sin(a) * 0.8,
          }
          w.pack.forEach((r, j) => {
            const gap =
              count === 1 ? 2 + 3 * Math.cos(a) : 5 + Math.floor(j / 2) * 7 + Math.cos(a + j) * 2.8
            Object.assign(r.car, c, {
              s: s + gap,
              u: count === 1 ? 1.55 : (j % 2 ? 1 : -1) * (2.8 + Math.sin(a + j) * 0.75),
            })
          })
          w.stage(c, 8, 0, false)
          const eye = offset(t.at(s - 8), c.u * 0.5, count === 7 ? 4 : 2.65)
          const look = offset(t.at(s + 6), 0, -0.2)
          const camera = w.camera
          camera.position.copy(eye)
          camera.lookAt(look.x, look.y, look.z)
          camera.fov = 52
          camera.updateProjectionMatrix()
          w.expose(c, undefined, 0)
          images.push(w.renderer.domElement.toDataURL('image/jpeg', 0.93).split(',')[1])
        }
        return images
      },
      { count, start },
    )
    const data = frames.map((x) => Buffer.from(x, 'base64'))
    writeFileSync('public/' + mode + '.jpg', data[0])
    const res = spawnSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        '24',
        '-vcodec',
        'mjpeg',
        '-i',
        '-',
        '-an',
        '-c:v',
        'libx264',
        '-crf',
        '24',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        'public/' + mode + '.mp4',
      ],
      { input: Buffer.concat(data) },
    )
    if (res.status) throw Error(String(res.stderr))
    console.log(mode, data[0].length)
  }
} finally {
  await b.close()
}

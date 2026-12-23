// Capture the demo pilot through consecutive corners, without the racing HUD.
import { browser, base } from './browser.mjs'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const b = await browser()
try {
  const page = await b.newPage({ viewport: { width: 960, height: 1080 } })
  await page.goto(base)
  await page.waitForFunction(() => window.gp?.view === 'home')
  await page.evaluate(async () => {
    await gp.assets
    gp.freeze()
  })
  await page.click('[data-do=example]')
  await page.waitForFunction(() => gp.view === 'race')
  const images = await page.evaluate(async () => {
    const { world: w, track: t } = gp
    const { tick, start, pilot } = await import('/src/drive.ts')
    const c = start(),
      trace = [],
      frames = []
    w.pack = []
    for (let i = 0; i < 1440; i++) {
      tick(c, t, pilot(c, t))
      trace[c.ticks] = { ...c }
      if (i < 480 || i % 4) continue
      w.frame(c, 8, 0, false, undefined, (k) => trace[k])
      frames.push(w.renderer.domElement.toDataURL('image/jpeg', 0.93).split(',')[1])
    }
    return frames
  })
  const data = images.map((x) => Buffer.from(x, 'base64'))
  writeFileSync('public/drift.jpg', data[105])
  const r = spawnSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      '30',
      '-vcodec',
      'mjpeg',
      '-i',
      '-',
      '-an',
      '-c:v',
      'libx264',
      '-crf',
      '25',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      'public/drift.mp4',
    ],
    { input: Buffer.concat(data) },
  )
  if (r.status) throw Error(String(r.stderr))
} finally {
  await b.close()
}

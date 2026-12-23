// Run against npm run dev with GP_URL pointing to the development server.
import { browser, base } from './browser.mjs'
import { keys } from '../src/replay.ts'
import { strikeRate } from '../src/drive.ts'
import { strikeLap } from './strike.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const { inputs, events, finish } = strikeLap()
assert.deepEqual(
  events.map((e) => e[0]),
  ['hit', 'down', 'hit'],
)
const dir = process.env.OUT || 'review/finish'
mkdirSync(dir, { recursive: true })
const b = await browser()
try {
  const page = await b.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base)
  await page.waitForFunction(() => window.gp?.view === 'home')
  await page.evaluate(async () => {
    await gp.assets
    gp.freeze()
  })
  await page.click('[data-do=example]')
  await page.waitForFunction(() => gp.view === 'race')
  await page.evaluate(() => gp.advance(gp.gridTicks))
  let last = 0,
    frame = 0
  for (const [name, start, end] of [
    ['strike', events[0][1], 100],
    ['down', events[1][1], 395],
    ['return', events[1][1] + 600, 64],
    ['second', events[2][1], 94],
    ['finish', inputs.length, 398],
  ]) {
    let prev,
      peak = 0,
      at = 0,
      age = -24
    console.log(name, start, frame)
    while (age <= end) {
      const next = start + Math.floor(age)
      const commands = Array.from({ length: next - last }, (_, i) => keys(inputs[last + i] ?? 7))
      const pose = await page.evaluate((cmd) => {
        if (cmd.length && gp.view === 'race') gp.driveFrames(cmd)
        const c = gp.world.camera
        return [...c.quaternion.toArray(), c.fov]
      }, commands)
      last = next
      if (prev) {
        const d =
          (Math.acos(Math.min(1, Math.abs(prev.slice(0, 4).reduce((v, x, k) => v + x * pose[k], 0)))) *
            360) /
          Math.PI
        if (d > peak) {
          peak = d
          at = age
        }
      }
      prev = pose
      if (process.env.FILM && frame % 2 === 0)
        await page.screenshot({
          path: dir + '/' + String(frame / 2).padStart(4, '0') + '.jpg',
          quality: 90,
        })
      frame++
      age += 2 * (name === 'strike' || name === 'second' ? strikeRate(Math.floor(age) / 120) : 1)
    }
    console.log(name, 'peak degrees/frame', peak, at)
  }
  await page.locator('.finish').waitFor({ timeout: 3000 })
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect.getTiming().iterations === 1)
        .map((a) => a.finished),
    ),
  )
  assert.equal(await page.evaluate(() => gp.car.finish), finish)
  console.log('finish', finish, await page.locator('.race-strip').innerText())
  await page.screenshot({ path: dir + '/result.jpg' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => gp.world.W === 390)
  await page.evaluate(() => gp.advance(0))
  await page.waitForFunction(
    () => document.querySelector('.race-strip').getBoundingClientRect().bottom > 600,
  )
  await page.screenshot({ path: dir + '/portrait.png', fullPage: true })
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}

import { browser, base } from './browser.mjs'
import assert from 'node:assert/strict'
const b = await browser()
try {
  const p = await b.newPage()
  await p.goto(base)
  for (const [width, height] of [
    [1203, 1135],
    [1440, 800],
    [768, 1024],
    [320, 568],
    [390, 844],
    [568, 320],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => document.fonts.ready)
    await p.locator('.solo input').hover()
    await p.mouse.move(width - 44, height * 0.45)
    await p.waitForFunction(
      () => parseFloat(document.querySelector('.attract').style.getPropertyValue('--pan')) < 0,
      null,
      { timeout: 1500 },
    )
    assert(
      await p
        .locator('.byline')
        .evaluate(
          (el) =>
            getComputedStyle(el).borderTopWidth === '0px' &&
            Array.from(el.querySelectorAll('b')).every(
              (b) => getComputedStyle(b).textDecorationLine === 'none',
            ),
        ),
    )
    assert(
      await p
        .locator('.preview')
        .evaluateAll(
          (cards) => cards.length === 3 && cards.every((c) => Math.abs(c.clientWidth - c.clientHeight) < 2),
        ),
    )
    await p.waitForFunction(
      () => Array.from(document.querySelectorAll('video')).every((v) => v.currentTime > 0.4),
      null,
      { timeout: 4000 },
    )
    console.log(
      width,
      await p.locator('video').evaluateAll((vs) => vs.map((v) => [v.currentTime, v.error?.message])),
    )
    await p.screenshot({ path: (process.env.OUT || '.') + '/modes' + width + '.jpg' })
  }
  for (const option of ['online', 'solo', 'grid']) {
    await p.locator('.' + option + ' input').check()
    assert.equal(await p.locator('#solo button').innerText(), option === 'online' ? 'Host' : 'Race')
  }
} finally {
  await b.close()
}

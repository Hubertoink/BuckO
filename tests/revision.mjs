import { launch } from './browser.mjs'
import { createAssistant } from '../assistant-server.mjs'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const { browser, page: p } = await launch()
p.setDefaultTimeout(4500)
const errors = []
p.on('pageerror', (err) => errors.push(err))
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const shot = async (n) => {
  await p.waitForTimeout(420)
  await p.screenshot({ path: 'test-results/' + n + '.png' })
}
const close = async () => {
  await click('Schließen')
  await p.locator('.dialog').waitFor({ state: 'detached' })
}
const db = () =>
  p.evaluate(() => JSON.parse(localStorage.getItem('bucko.study.1')).state)
const calls = []
const server = createAssistant({
  apiKey: 'testing-only',
  request: async (url, options) => {
    const body = JSON.parse(options.body)
    calls.push(body)
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                draft: JSON.parse(body.input).question.includes(
                  'Antwortentwurf',
                ),
                genres: ['Post-Punk', 'post-punk'],
                text: 'Post-Punk steht im Mailtext.',
              }),
            },
          ],
        },
      ],
    })
  },
})
try {
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.mouse.move(10, 10)
  await p.waitForTimeout(500)
  assert.equal(
    await p
      .locator('.mailTools')
      .evaluate((el) => getComputedStyle(el).opacity),
    '0',
  )
  await p.locator('.toolbar').hover()
  await p.waitForTimeout(300)
  assert.equal(
    await p
      .locator('.mailTools')
      .evaluate((el) => getComputedStyle(el).opacity),
    '1',
  )
  await click('Seitenleiste ausblenden')
  await click('Nächste Nachricht')
  assert(await p.locator('.inbox > .inspector').isHidden())
  await click('Vorherige Nachricht')
  await click('Seitenleiste einblenden')
  assert(await p.locator('.inbox > .inspector').isVisible())
  await click('E-Mail-Genres bearbeiten')
  await shot('genres')
  await p.locator('.hintTag').click()
  const field = p.getByLabel('Genre eingeben')
  await field.fill('Waves')
  await field.press('Enter')
  await click('Genres schließen')
  await click('Band-Genres bearbeiten')
  await field.fill('Noise Pop')
  await field.press('Enter')
  await click('Genres schließen')
  await p.reload()
  const stored = (await db()).artists[0]
  assert.deepEqual(stored.bandTags, ['Post-Punk', 'Indie Rock', 'Noise Pop'])
  assert.deepEqual(stored.mailTags, ['Post-Punk', 'Waves'])
  await p.keyboard.press('Control+k')
  await p.locator('.form .lookup input').fill('Waves')
  assert.equal(await p.locator('.hit').count(), 1)
  await close()
  assert.equal(await p.locator('.chatLaunch').count(), 0)
  await click('Einstellungen')
  await click('Pfirsich & Gold')
  await p.getByRole('checkbox').check()
  await close()
  await shot('warm')
  await click('Chat öffnen')
  await click('Genres erkennen')
  await p.locator('.chatList .resultTag').first().waitFor()
  await shot('chat')
  assert.match(await p.locator('.chatList').innerText(), /Post-Punk/)
  const question = p.getByLabel('Frage stellen')
  await question.fill('Schreib mir einen Entwurf')
  await click('Frage senden')
  const partial = p.locator('.revealingText')
  await partial.waitFor()
  const beginning = await partial.innerText()
  await p.waitForTimeout(140)
  const later = await partial.innerText()
  assert.ok(later.startsWith(beginning) && later.length > beginning.length)
  await click('Antwort sofort anzeigen')
  assert.match(await p.locator('.draftText p').innerText(), /Viele Grüße/)
  assert.equal(await partial.count(), 0)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await question.fill('Schreib mir einen zweiten Entwurf')
  await click('Frage senden')
  await p.locator('.draftText').nth(1).waitFor()
  assert.equal(await partial.count(), 0)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  const head = await p.locator('.chatHead').boundingBox()
  await p.mouse.move(head.x + 70, head.y + 20)
  await p.mouse.down()
  await p.mouse.move(head.x - 110, head.y - 80, { steps: 4 })
  await p.mouse.up()
  assert.ok((await p.locator('.chatHead').boundingBox()).x < head.x - 130)
  await click('Chat minimieren')
  await click('Kalender')
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [920, 720],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(300)
    const deltas = await p.evaluate(async () => {
      const turns = []
      const next = document.querySelector('[aria-label="Nächster Monat"]')
      for (let i = 0; i < 12; i++) {
        next.click()
        for (let f = 0; f < 3; f++) {
          await new Promise((resolve) => requestAnimationFrame(resolve))
          const g = document.querySelector('.gridScroll'),
            b = next.getBoundingClientRect()
          turns.push([
            g.scrollWidth - g.clientWidth,
            g.scrollHeight - g.clientHeight,
            b.x,
            b.y,
            document.documentElement.scrollWidth - innerWidth,
          ])
        }
      }
      return turns
    })
    console.log('Monthly layout', width, [
      ...new Set(deltas.map((t) => t.join(','))),
    ])
    assert.equal(new Set(deltas.map((t) => t[2] + ',' + t[3])).size, 1)
    assert.ok(
      deltas.every(
        (t) => t[0] === 0 && t[4] === 0 && (width <= 900 || t[1] === 0),
      ),
    )
  }
  console.log('Tags, hover, local chat and calendar OK')
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  assert.equal(
    (
      await fetch(origin + '/api/assistant', {
        method: 'POST',
        headers: {
          Origin: 'https://example.com',
          'Content-Type': 'application/json',
        },
        body: '{}',
      })
    ).status,
    403,
  )
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.goto(origin)
  await click('E-Mail-Genres bearbeiten')
  await click('Mit KI aus Mail erkennen')
  await p.locator('.hintTag').waitFor()
  assert.equal(await p.locator('.mailTags span').innerText(), 'Genres')
  await p.locator('.hintTag').click()
  await click('Genres schließen')
  await click('Chat öffnen')
  await click('Genres erkennen')
  await p.getByText('Post-Punk steht im Mailtext.').waitFor()
  assert.equal(calls.length, 2)
  assert.equal(calls[0].store, false)
  assert.equal(calls[0].text.format.strict, true)
  assert.equal(JSON.parse(calls[0].input).context.dates, undefined)
  await p.getByLabel('Frage stellen').fill('Schreib mir einen Antwortentwurf')
  await click('Frage senden')
  await p.getByLabel('Vorschlag kopieren').waitFor()
  assert.deepEqual(errors, [])
  console.log('API presence, request, schema and confirmation OK (mock)')
} finally {
  server.close()
  await browser.close()
}

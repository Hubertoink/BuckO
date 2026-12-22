import { launch } from './browser.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { analyze, local } from '../server/organize.mjs'
const { browser, page: p } = await launch()
const root = 'http://127.0.0.1:4897'
const errors = []
p.setDefaultTimeout(7500)
p.on('pageerror', (e) => errors.push(e.message))
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const shot = async (n) => {
  await p.waitForTimeout(380)
  await p.screenshot({ path: 'test-results/' + n + '.png' })
}
const login = async (page) => {
  await page.goto(root)
  await page.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
  await page
    .getByLabel('Passwort', { exact: true })
    .fill(process.env.BUCKO_PASSWORD)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await page.locator('.listtitle').waitFor()
}
try {
  await p.setViewportSize({ width: 1360, height: 860 })
  await click('Antworten')
  await click('Cc / Bcc')
  for (const field of ['An', 'CC', 'BCC']) {
    await click('Kontakt auswählen · ' + field)
    const search = p.getByPlaceholder('Kontakt suchen')
    await search.fill('blue')
    const rect = await p
      .locator('#' + (field === 'An' ? 'to' : field.toLowerCase()))
      .boundingBox()
    const popup = await search.boundingBox()
    assert.ok(
      popup.y >= rect.y + rect.height && popup.y < rect.y + rect.height + 40,
    )
    if (field === 'CC') await shot('dropdown')
    await search.press('ArrowDown')
    await p.keyboard.press('Enter')
    assert.match(
      await p
        .locator('#' + (field === 'An' ? 'to' : field.toLowerCase()))
        .inputValue(),
      /bluehours/,
    )
  }
  console.log('Recipient dropdown anchor and keyboard OK')
  for (const route of ['workspace', 'review', 'settings', 'assistant/status'])
    assert.equal((await fetch(root + '/api/' + route)).status, 401)
  await login(p)
  const other = await browser.newPage()
  await login(other)
  assert.equal(
    await p.evaluate(() => localStorage.getItem('bucko.study.1')),
    null,
  )
  await p.route('**/api/check-key', (r) =>
    r.fulfill({ json: { status: 'ok' } }),
  )
  await click('Einstellungen')
  await click('KI & Routinen')
  await p.locator('input[placeholder="Optional"]').fill('test-key-only')
  await click('Einstellungen speichern')
  await p.getByText('Einstellungen gespeichert.').waitFor()
  await p.reload()
  await p.locator('.chatLaunch').waitFor()
  const data = await p.evaluate(() =>
    fetch('/api/workspace').then((r) => r.text()),
  )
  assert.ok(!data.includes('test-key-only'))
  await click('Einstellungen')
  await click('KI & Routinen')
  await click('API-Key entfernen')
  await p.getByText('Einstellungen gespeichert.').waitFor()
  await click('Schließen')
  await p.locator('.listtitle .menu > button').click()
  await click('Import & Zuordnung')
  const id = randomUUID()
  const mail =
    'From: Emilia <emilia@example.org>\r\nTo: venue@example.org\r\nSubject: Booking: Aster\r\nMessage-ID: <' +
    id +
    '@example.org>\r\n\r\nWir sind Aster aus Hamburg. Wir spielen Indie Rock am 2027-10-28.'
  await p.locator('.import input').setInputFiles({
    name: 'mail.eml',
    mimeType: 'message/rfc822',
    buffer: Buffer.from(mail),
  })
  await p.locator('.reviewRow').first().click()
  await shot('review')
  assert.equal(await p.getByLabel('Bandname').inputValue(), 'Aster')
  await click('Als Anfrage übernehmen')
  await p.locator('.dialog').waitFor({ state: 'detached' })
  await p.locator('.note').fill(id)
  await other.waitForFunction(
    (value) => document.querySelector('.note')?.value === value,
    id,
    { timeout: 13000 },
  )
  const info = await p.evaluate(() =>
    fetch('/api/workspace').then((r) => r.json()),
  )
  assert.equal(info.state.events.length, 0)
  const verdicts = await p.evaluate(
    async ({ mail, info }) => {
      const send = (path, json) =>
        fetch('/api/' + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(json),
        })
      const added = (
        await (await send('import', { source: btoa(mail) })).json()
      ).added
      const conflict = (
        await send('workspace', {
          revision: info.revision - 1,
          state: info.state,
        })
      ).status
      return [added, conflict]
    },
    { mail, info },
  )
  assert.deepEqual(verdicts, [false, 409])
  await click('Einstellungen')
  await click('Alle Geräte abmelden')
  await p.getByLabel('Benutzername').waitFor()
  assert.equal((await other.request.get(root + '/api/workspace')).status(), 401)
  assert.equal(
    local({ body: 'casino bitcoin giveaway', subject: 'Booking' }).type,
    'spam',
  )
  const analysis = await analyze(
    'test',
    { subject: 'Booking', body: 'Wir sind Aster aus Hamburg. Indie Rock.' },
    '',
    async () =>
      Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: JSON.stringify({
                  type: 'booking',
                  band: 'Aster',
                  city: 'Hamburg',
                  dates: [],
                  confidence: 0.97,
                  evidence: 'Wir sind Aster',
                  intent: 'overview',
                  support: false,
                  genres: ['Indie Rock', 'House'],
                }),
              },
            ],
          },
        ],
      }),
  )
  assert.deepEqual(analysis.genres, ['Indie Rock'])
  assert.deepEqual(errors, [])
  console.log(
    'Private login, saved API setting, EML, screening, duplicate, sync, conflict, logout and simulated extraction OK',
  )
} finally {
  await browser.close()
}

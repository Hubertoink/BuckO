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
  async function followup(text) {
    const raw = [
      'From: Emilia <emilia@example.org>',
      'To: venue@example.org',
      'Subject: Re: Booking: Aster',
      'Message-ID: <' + randomUUID() + '@example.org>',
      'In-Reply-To: <' + id + '@example.org>',
      'Date: ' + new Date().toUTCString(),
      '',
      'Hallo,',
      text,
      '',
      'On Wed, Alex wrote:',
      'Alte Nachricht',
    ].join('\r\n')
    const added = await p.evaluate(
      async (source) =>
        (
          await (
            await fetch('/api/import', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ source }),
            })
          ).json()
        ).added,
      Buffer.from(raw).toString('base64'),
    )
    assert(added)
    await p.reload()
    await p.locator('.row').first().waitFor()
  }
  await followup('Wann beginnt der Soundcheck?')
  await click('Artists')
  await p
    .locator('.gallery .portrait')
    .filter({ hasText: 'Aster' })
    .first()
    .click()
  await click('Antworten')
  assert.ok((await p.locator('.writeBody').boundingBox()).height >= 330)
  await p.locator('.replySnippet').click()
  const preview = p.locator('.replyScroll .richMail')
  await preview.waitFor()
  assert.match(await preview.innerText(), /Wann beginnt der Soundcheck/)
  assert.equal(await p.locator('.writeBody').innerText(), '')
  assert.equal(await p.locator('#subject').inputValue(), 'Re: Booking: Aster')
  await shot('replyPreview')
  assert.match(
    await p.locator('.composeCalendar').innerText(),
    /Keine anstehenden Termine/,
  )
  await click('Bezugsnachricht einklappen')
  assert.equal(await preview.count(), 0)
  await click('Bezugsnachricht ausklappen')
  await p.locator('.replyHeading .sourceMail').click()
  await p.locator('.mailModal .sourceCard .richMail').waitFor()
  await click('Mail schließen')
  await p.setViewportSize({ width: 390, height: 770 })
  await shot('replyMobile')
  assert(
    await p
      .locator('.composer')
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  )
  await p.setViewportSize({ width: 1360, height: 860 })
  await p.locator('.writeBody').fill('Um 17 Uhr.')
  const saved = p.waitForResponse(
    (r) =>
      r.url().endsWith('/api/workspace') && r.request().method() === 'POST',
  )
  await click('Entwurf speichern')
  await saved
  const draft = (await (await p.request.get(root + '/api/workspace')).json())
    .state.drafts[0]
  assert.equal(draft.body, 'Um 17 Uhr.')
  assert(!JSON.stringify(draft).includes('Soundcheck'))
  await followup('Noch eine andere Frage')
  await p.locator('nav button').first().click()
  const draftRow = p
    .locator('.mailRow')
    .filter({ has: p.locator('.rowDraft') })
    .first()
  await draftRow.hover()
  const shortcut = draftRow.locator('.rowDraft')
  const trash = draftRow.locator('.trashRow')
  const left = await shortcut.boundingBox()
  const right = await trash.boundingBox()
  assert.ok(left.x + left.width <= right.x && left.y === right.y)
  await shortcut.hover()
  await p.waitForTimeout(230)
  await shot('draftShortcut')
  await shortcut.click()
  assert.equal(await p.locator('.writeBody').innerText(), 'Um 17 Uhr.')
  await click('Schließen')
  await p.locator('.listtitle .menu>button').click()
  await click('Entwürfe')
  await p.locator('.row').first().click()
  await click('Bezugsnachricht ausklappen')
  await preview.waitFor()
  assert.match(await preview.innerText(), /Wann beginnt der Soundcheck/)
  await click('Schließen')
  console.log(
    'Reply preview, source, mobile, pinned draft and separated content OK',
  )
  // Simulate the already synced sent folder without sending anything.
  const sentId = 80001
  const sentText =
    'Der Soundcheck ist um 17 Uhr bestätigt. ✉ Kontakt: band+booking@example.org.'
  const thread = (
    await (await p.request.get(root + '/api/letters')).json()
  ).threads.find((t) => t.messages.some((m) => m.inbound === draft.replyTo))
  const incoming = thread.messages.at(-1)
  await p.route('**/api/letters', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    const t = json.threads.find((t) => t.id === thread.id)
    t.messages.at(-1).answeredBy = sentId
    t.messages.push({
      ...incoming,
      id: sentId,
      inbound: undefined,
      sent: true,
      sender: 'Venue',
      email: 'venue@example.org',
      to: incoming.email,
      toList: [incoming.email, 'booking@example.org'],
      ccList: ['stage@example.org', 'tech@example.org'],
      stamp: new Date(Date.parse(incoming.stamp) + 60000).toISOString(),
    })
    await route.fulfill({ response, json })
  })
  const detail = '**/api/letters/' + thread.id
  await p.route(detail, async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: [
        ...(await response.json()),
        { id: sentId, runs: [{ text: sentText }] },
      ],
    })
  })
  await p.route('**/api/workspace?*', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    if (json.state) {
      const band = json.state.artists.find((b) => b.name === 'Aster').id
      const slot = (date, kind) => ({
        id: date,
        date,
        kind,
        band,
        role: 'Support',
        time: '19:30',
      })
      json.state.events = [
        slot('2037-01-02', 1),
        slot('2037-02-04', 2),
        slot('2020-03-05', 2),
      ]
    }
    await route.fulfill({ response, json })
  })
  await p.reload()
  await p.locator('.listtitle .menu>button').click()
  await click('Gesendet')
  const own = p.locator('.sentReader .mailCard.own').first()
  await own.locator('.recipientsToggle').click()
  const details = own.locator('.recipientDetails')
  assert.match(await details.innerText(), /stage@example.org/)
  assert.equal(await details.locator('a').count(), 5)
  await shot('sentAddresses')
  await p.setViewportSize({ width: 390, height: 770 })
  await p.locator('.rows .row').first().click()
  await own.locator('.recipientsToggle span').waitFor()
  await shot('sentAddressesMobile')
  await p.setViewportSize({ width: 1360, height: 860 })
  const link = own.locator('.richMail .mailAddress').first()
  assert.equal(
    await link.getAttribute('href'),
    'mailto:band+booking@example.org',
  )
  await link.click()
  assert.equal(await p.locator('#to').inputValue(), 'band+booking@example.org')
  await click('Schließen')
  console.log('Sent To/Cc disclosure and in-app address links verified')
  await click('Artists')
  await p
    .locator('.gallery .portrait')
    .filter({ hasText: 'Aster' })
    .first()
    .click()
  await p.locator('.answeredNote').waitFor()
  await shot('answeredProfile')
  await p.locator('.answeredNote .sourceMail').click()
  await p
    .locator('.sourceCard .richMail')
    .filter({ hasText: sentText })
    .waitFor()
  await click('Mail schließen')
  await p
    .locator('.profile')
    .getByRole('button', { name: 'Weiterschreiben' })
    .click()
  await click('Eigene Antwort ausklappen')
  await preview.waitFor()
  assert.match(await preview.innerText(), /17 Uhr bestätigt/)
  assert.equal(await p.locator('#to').inputValue(), incoming.email)
  assert.equal(await p.locator('.writeBody').innerText(), '')
  const cal = p.locator('.composeCalendar')
  assert.equal(
    await cal.locator('time').first().getAttribute('datetime'),
    '2037-02-04',
  )
  assert.match(await cal.innerText(), /Bestätigt/)
  assert.match(await cal.innerText(), /19:30 Uhr · Support/)
  await shot('answeredComposer')
  await cal.locator('button').click()
  assert.equal(await cal.locator('time').count(), 2)
  assert.match(await cal.innerText(), /Option/)
  await p.setViewportSize({ width: 390, height: 770 })
  await shot('composerCalendarMobile')
  assert(
    await p
      .locator('.composer')
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  )
  await p.setViewportSize({ width: 1360, height: 860 })
  await cal.locator('button').click()
  await p.unroute('**/api/workspace?*')
  await click('Bezugsnachricht ausklappen')
  assert.match(await preview.innerText(), /Noch eine andere Frage/)
  await click('Schließen')
  await p.unroute('**/api/letters')
  await p.unroute(detail)
  console.log('Sent response status, exact source and composer context OK')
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
                  cityProof:'Wir sind Aster aus Hamburg.',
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

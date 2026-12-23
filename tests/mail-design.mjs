import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { launch } from './browser.mjs'
import { composeMail } from '../server/outgoing.mjs'
import { pruneImages } from '../server/draft-images.mjs'
import PostalMime from 'postal-mime'
import pg from 'pg'

const base = {
  id: randomUUID(),
  to: 'artist@example.org',
  body: 'Tickets',
  subject: 'Event',
}
async function encode(d, query) {
  const { raw } = await composeMail(d, 'venue@example.org', {}, query)
  return new PostalMime().parse(raw)
}
const sample = await encode({
  ...base,
  html: '<div data-block="event" data-tone="mint" style="color:bad">Gig</div><a data-block="button" href="https://example.org/tickets">Tickets</a><a data-block="button" href="javascript:bad">No</a><a data-block="social" data-icon="instagram" href="https://instagram.com/demo/">Instagram</a>',
})
assert.match(sample.html, /border-left:4px solid #80deb9/)
assert.match(sample.html, /href="https:\/\/example.org\/tickets"/)
assert.doesNotMatch(sample.html, /javascript|bad|data-block/)
assert.equal(sample.attachments.length, 1)
assert.ok(sample.html.includes(sample.attachments[0].contentId.slice(1, -1)))
const live = !!process.env.BUCKO_MOCK_WEB
const db = live ? new pg.Client() : null
const { page: p, browser } = await launch()
const signature = 'Venue Signature ' + randomUUID().slice(0, 6)
const click = (name) =>
  p.getByRole('button', { name, exact: true }).first().click()
p.setDefaultTimeout(4800)
const editor = p.locator('.writeBody:visible')
const field = p.getByLabel('Text des Bausteins')
const errors = []
p.on('pageerror', (err) => errors.push(err))
try {
  await p.setViewportSize({ width: 1400, height: 910 })
  if (live) {
    assert.equal(process.env.PGHOST, '127.0.0.1')
    await db.connect()
    await p.route('**/api/workspace**', async (r) => {
      const response = await r.fetch()
      const data = await response.json()
      if (data.config) data.config.configured = true
      await r.fulfill({ response, json: data })
    })
    await p.route('**/api/assistant/workspace', (r) =>
      r.fulfill({
        json: { text: 'Testvorschlag aus der KI', draft: true, genres: [] },
      }),
    )
    await p.goto('http://127.0.0.1:4897')
    await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
    await p
      .getByLabel('Passwort', { exact: true })
      .fill(process.env.BUCKO_PASSWORD)
    await click('Anmelden')
  }
  await click('Mail-Design')
  await click('Smartphone')
  await click('Dunkle Vorschau')
  await p.locator('.mdPaper.dark.mdPhone').waitFor()
  if (!live) {
    await p.getByLabel('Band für die Vorlage').selectOption({ index: 2 })
    await click('Entwurf öffnen')
    await editor.locator('[data-block=event]').waitFor()
    assert.doesNotMatch(await editor.innerText(), /\[Konzertdatum\]/)
    await p.locator('.draftWindow .windowClose').click()
  }
  await click('Signaturen')
  await click('Signatur anlegen')
  await p.locator('.mdEditor label input').first().fill(signature)
  await field.fill('Mit Grüßen')
  await click('Baustein')
  await click('Social Links')
  await p
    .getByLabel('Instagram', { exact: true })
    .fill('https://instagram.com/example')
  const label = p.getByLabel('Instagram · Anzeigename')
  await label.fill('Fotos & <News>')
  const social = p.locator('.mdPaper a[data-icon="instagram"]')
  assert.equal(await social.innerText(), 'Fotos & <News>')
  assert.equal(
    await social.getAttribute('href'),
    'https://instagram.com/example',
  )
  await label.fill(' ')
  assert.equal(await social.innerText(), 'Instagram')
  await label.fill('Fotos & News')
  await click('Baustein')
  await click('Logo')
  await p.locator('.mdImage input').setInputFiles('server/mail-website.png')
  await p.locator('.mdPaper img').evaluate((i) => i.decode())
  await p
    .getByLabel('Neue Nachrichten', { exact: true })
    .selectOption({ label: signature })
  await p
    .getByLabel('Antworten', { exact: true })
    .selectOption({ label: 'Kurz' })
  await click('Vorlagen')
  await click('Vorlage anlegen')
  const title = 'Vorlage ' + randomUUID().slice(0, 6)
  await p.locator('.mdEditor label input').first().fill(title)
  await field.fill('Text ')
  await p.locator('.mdTokens summary').click()
  await click('Band')
  assert.equal(await field.inputValue(), 'Text [Band]')
  await field.fill('Unsere Infos')
  await click('Baustein')
  await click('Button')
  await field.fill('Programm')
  await p.locator('.mdEditPart input').fill('https://example.org/event')
  await p.waitForTimeout(1000)
  await p.reload()
  await click('Mail-Design')
  await click(title)
  assert.equal(await p.locator('.mdPaper a').first().innerText(), 'Programm')
  assert.ok((await p.locator('.mdPaper').innerText()).includes('Mit Grüßen'))
  await p.locator('nav button').first().click()
  await click('Neue Nachricht')
  assert.equal(await editor.locator('[data-block=signature]').count(), 1)
  await p.locator('#to').fill(base.to)
  await p.locator('#subject').fill(title)
  await editor.press('Control+Home')
  await p.keyboard.type('Hallo /vorlage')
  await p.keyboard.press('Enter')
  await click(title)
  assert.match(await editor.innerText(), /Hallo[\s\S]*Unsere Infos/)
  assert.doesNotMatch(await editor.innerText(), /vorlage/)
  assert.equal(
    await editor.locator('a').first().getAttribute('href'),
    'https://example.org/event',
  )
  assert.equal(await p.locator('#subject').inputValue(), title)
  if (live) {
    await click('Entwurf speichern')
    await p.waitForTimeout(1150)
    const query = (sql, params) => db.query(sql, params)
    const {
      rows: [{ state }],
    } = await query('select state from bucko_workspace where id=1')
    const saved = state.drafts.find((d) => d.subject === title)
    assert.ok(saved.html.includes('data-block="button"'))
    await query(
      "UPDATE draft_images SET created_at=now()-interval '2 days' WHERE draft='00000000-0000-4000-8000-000000000000'",
    )
    await pruneImages(query)
    const mail = await encode(saved, query)
    assert.match(mail.html, /Fotos &amp; News/)
    assert.match(mail.html, /width="104"/)
    assert.equal(mail.attachments.length, 2)
    assert.doesNotMatch(mail.html, /\/api\//)
    await click('Mail-Design')
    await p.locator('.mdAI summary').click()
    await p.locator('.mdAI textarea').fill('Nenne die nächste Show.')
    await click('Vorschlag erstellen')
    await p.locator('.mdPaper').getByText('Testvorschlag aus der KI').waitFor()
    await click('Zurücksetzen')
    await click('Chat öffnen')
    await p
      .getByLabel('Frage stellen')
      .fill('Bitte einen Mailentwurf mit Veranstaltungsinfos erstellen.')
    await click('Frage senden')
    await click('Als Entwurf öffnen')
    await p
      .locator('.mdModal .mdPaper')
      .getByText('Testvorschlag aus der KI')
      .waitFor()
    await p
      .locator('.mdModal')
      .getByRole('button', { name: 'Entwurf öffnen' })
      .click()
    await editor.getByText('Testvorschlag aus der KI').waitFor()
  } else {
    await click('Mail-Design einfügen')
    await click('Signatur')
    await click('Ohne Signatur')
    assert.equal(await editor.locator('[data-block=signature]').count(), 0)
    await p.locator('.draftWindow .windowClose').click()
    await click('Antworten')
    assert.match(await editor.innerText(), /Viele Grüße/)
    await editor.press('Control+Home')
    await p.keyboard.type('/linie')
    await p.keyboard.press('Enter')
    await editor.locator('[data-block=line]').waitFor()
  }
  assert.deepEqual(errors, [])
  console.log(
    'Mail design, template insertion, signatures, custom links and private images OK',
    live ? '(local server)' : '(demo)',
  )
} finally {
  await browser.close()
  await db?.end()
}

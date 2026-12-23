import { launch } from './browser.mjs'
import { collectSent } from '../server/contacts.mjs'
import { probe } from '../server/organize.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const { browser, page: p } = await launch()
const root = 'http://127.0.0.1:4897'
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const shot = async (n) => {
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'test-results/v3-' + n + '.png' })
}
p.setDefaultTimeout(7500)
try {
  const sent = await collectSent(
    {
      list: async () => [{ path: 'Sent', specialUse: '\\Sent' }],
      mailboxOpen: async (folder, opts) => {
        assert.ok(opts.readOnly)
        return { uidValidity: 1, uidNext: 4, exists: 1 }
      },
      search: async () => [3],
      fetchAll: async (_, q) => {
        assert.deepEqual(q, { headers: ['To', 'Cc', 'Bcc'] })
        return [
          {
            headers: Buffer.from(
              'To: Demo <hello@example.org>\r\nCc: CC <cc@example.org>\r\nBcc: hello@example.org\r\n\r\n',
            ),
          },
        ]
      },
    },
    null,
    'me@example.org',
  )
  assert.equal(sent.contacts.length, 2)
  assert.equal(
    await probe('test', 'gpt-6.2-sol', async () =>
      Response.json({ id: 'gpt-6.2-sol' }),
    ),
    'ok',
  )
  assert.equal(
    await probe(
      'test',
      'gpt-6.2-sol',
      async () => new Response(null, { status: 401 }),
    ),
    'key',
  )
  await p.setViewportSize({ width: 1366, height: 840 })
  await p.goto(root)
  await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
  await p
    .getByLabel('Passwort', { exact: true })
    .fill(process.env.BUCKO_PASSWORD)
  await click('Anmelden')
  await p.locator('.listtitle').waitFor()
  const auth = (await p.context().cookies())[0]
  assert.ok(auth.httpOnly && auth.expires > Date.now() / 1000 + 170 * 86400)
  const second = await browser.newPage({
    storageState: await p.context().storageState(),
  })
  await second.goto(root)
  await second.locator('.listtitle').waitFor()
  await second.close()
  const mail =
    'From: Emilia <emilia@example.org>\r\nSubject: Booking: Komet\r\nMessage-ID: <' +
    randomUUID() +
    '@example.org>\r\n\r\nWir sind Komet aus Hamburg. Wir spielen Indie Rock am 2027-10-28.'
  await p.evaluate(async (source) => {
    await fetch('/api/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
    })
  }, Buffer.from(mail).toString('base64'))
  await p.locator('.row').filter({ hasText: 'Booking: Komet' }).first().click()
  await p.locator('.inbound').waitFor()
  await shot('inbox')
  assert.match(await p.locator('.mailbody').innerText(), /Hamburg/)
  await click('Antworten')
  await click('Bezugsnachricht ausklappen')
  await p.locator('.replyScroll .richMail').waitFor()
  assert.match(
    await p.locator('.replyScroll .richMail').innerText(),
    /Komet aus Hamburg/,
  )
  await click('Schließen')
  await click('Markieren')
  await p.locator('[aria-label="Markierung entfernen"]').waitFor()
  await click('Markiert')
  await p.locator('.inbound').waitFor()
  await click('Kontaktbuch')
  assert.equal(await p.getByLabel('Name', { exact: true }).count(), 0)
  await click('Kontakt hinzufügen')
  await p.getByLabel('Name', { exact: true }).fill('Mara')
  await p.getByLabel('E-Mail', { exact: true }).fill('mara@example.org')
  await click('Kontakt speichern')
  const row = p.locator('.bookRow').filter({ hasText: 'Mara' })
  await row.waitFor()
  await p.getByLabel('Kontakte durchsuchen').fill('mara')
  await row.getByRole('button', { name: 'Bearbeiten' }).click()
  assert.equal(await p.getByLabel('Name', { exact: true }).inputValue(), 'Mara')
  await p.getByLabel('Name', { exact: true }).fill('Mara Kontakt')
  await click('Kontakt speichern')
  await row.filter({ hasText: 'Mara Kontakt' }).waitFor()
  assert.equal(await p.getByLabel('Kontakte durchsuchen').inputValue(), 'mara')
  await row.getByRole('button', { name: 'Bearbeiten' }).click()
  await p.keyboard.press('Escape')
  await p.locator('.contactEditor').waitFor({ state: 'detached' })
  assert.ok(await row.isVisible())
  await click('Schließen')
  await p.request.post(root + '/api/contacts', {
    headers: { Origin: root },
    data: { address: 'emilia@example.org', label: 'Emilia Kontakt' },
  })
  await click('Neue Nachricht')
  await p.locator('#to').fill('Aster')
  const aster = p.getByRole('option').filter({ hasText: 'emilia@example.org' })
  await aster.filter({ hasText: 'Emilia Kontakt' }).waitFor()
  assert.equal(await aster.count(), 1)
  assert.match(await aster.innerText(), /Emilia Kontakt/)
  await p.locator('#to').clear()
  assert.equal(await p.locator('.replyContext').count(), 0)
  await p.locator('#to').fill('mar')
  await p.getByRole('option').filter({ hasText: 'Mara' }).waitFor()
  await p.locator('#to').press('Enter')
  assert.equal(await p.locator('#to').inputValue(), 'mara@example.org')
  await p.locator('#subject').fill('Konzert im Oktober')
  const body = p.locator('.writeBody')
  await body.fill('Liebe Mara,')
  await body.press('Control+a')
  await click('Fett')
  assert.equal(await body.locator('b,strong').innerText(), 'Liebe Mara,')
  await shot('compose')
  await click('Entwurf speichern')
  await p.waitForTimeout(1000)
  await p.reload()
  await p.locator('.listtitle .menu>button').click()
  await click('Entwürfe')
  await p.locator('.row').first().click()
  assert.equal(await body.locator('b,strong').innerText(), 'Liebe Mara,')
  await click('Schließen')
  await p.route('**/api/check-key', (r) =>
    r.fulfill({ json: { status: 'ok' } }),
  )
  await click('Einstellungen')
  await click('KI & Routinen')
  await p.getByPlaceholder('Optional').fill('dummy')
  await p.locator('.keyDot.ok').waitFor()
  assert.equal(
    await p.getByLabel('Modell', { exact: true }).inputValue(),
    'gpt-6.2-sol',
  )
  await p.getByLabel('Modell', { exact: true }).scrollIntoViewIfNeeded()
  await shot('key')
  await click('Profil')
  await click('Abmelden')
  console.log(
    'Sent recipients, session restore, inbox without approval, flags, contacts, completion, rich drafts and model status OK',
  )
} finally {
  await browser.close()
}

// Run only with an isolated, empty test database.
import { launch } from './browser.mjs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const { browser, page: p } = await launch()
try {
  p.setDefaultTimeout(7500)
  await p.setViewportSize({ width: 1366, height: 840 })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.goto('http://127.0.0.1:4897')
  await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
  await p
    .getByLabel('Passwort', { exact: true })
    .fill(process.env.BUCKO_PASSWORD)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  await click('Anmelden')
  await p.locator('.listtitle').waitFor()
  const api = (path, body) =>
    p.evaluate(
      async ({ path, body }) => {
        const r = await fetch(
          '/api/' + path,
          body
            ? {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
              }
            : {},
        )
        if (!r.ok) throw Error(path + ' ' + r.status)
        return r.json()
      },
      { path, body },
    )
  const email = 'reminders@facebookmail.com'
  const add = (subject, from = email) =>
    api('import', {
      source: Buffer.from(
        'From: Facebook <' +
          from +
          '>\r\nMessage-ID: <' +
          randomUUID() +
          '@example.org>\r\nSubject: ' +
          subject +
          '\r\n\r\nTest',
      ).toString('base64'),
    })
  await api('settings', { key: 'test-no-requests', autoAI: false })
  await add('Test Reminder')
  await add('Registration', 'registration@facebookmail.com')
  await p.reload()
  const row = p.locator('.row').filter({ hasText: 'Test Reminder' }).first()
  await row.waitFor()
  await click('Chat öffnen')
  const field = p.getByLabel('Frage stellen')
  const height = async () => (await field.boundingBox()).height
  const initial = await height()
  await field.fill('Test '.repeat(200))
  assert((await height()) > initial && (await height()) <= 174)
  await field.fill('Kannst du alle Mails von Facebook')
  await field.press('Shift+Enter')
  assert((await field.inputValue()).includes('\n'))
  await field.pressSequentially('in den Papierkorb verschieben?')
  assert((await height()) > initial)
  await p
    .locator('.chatWindow')
    .screenshot({ path: 'test-results/chat-grow.png' })
  await field.press('Enter')
  await click(email + ' · Auswahl prüfen')
  assert.equal(await height(), initial)
  await click('Abbrechen')
  await click('Chat minimieren')
  await row.click({ button: 'right' })
  await p.getByRole('menuitem', { name: 'Absenderregel erstellen' }).click()
  await p.getByLabel(/1 vorhandene Mail/).check()
  await p
    .locator('.senderRule')
    .screenshot({ path: 'test-results/sender-rule.png' })
  await click('Aktivieren und verschieben')
  await p.getByText(/Absenderregel aktiviert/).waitFor()
  await click('Schließen')
  await add('Second Reminder', email.toUpperCase())
  const catalog = await api('letters')
  const trash = catalog.threads.filter((t) => t.trashed)
  assert.equal(trash.length, 2)
  assert.equal(catalog.threads.filter((t) => !t.trashed).length, 1)
  await api('letters/trash', { id: trash[0].messages[0].id, restore: true })
  await api('sender-rule', { action: 'remove', email, ids: [], imap: false })
  await add('Third Reminder')
  assert.equal(
    (await api('letters')).threads.filter((t) => t.trashed).length,
    1,
  )
  console.log(
    'Chat input, targeted sender rule, automatic import, restore and removal OK',
  )
} catch (e) {
  await p.screenshot({ path: 'test-results/sender-failure.png' })
  throw e
} finally {
  await browser.close()
}

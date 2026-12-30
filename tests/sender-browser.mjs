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
  await p.getByLabel('Zielordner', { exact: true }).selectOption('4')
  await p.getByLabel(/1 vorhandene Mail/).check()
  await p
    .locator('.senderRule')
    .screenshot({ path: 'test-results/sender-rule.png' })
  await click('Aktivieren und verschieben')
  await p.getByText(/Regel aktiviert/).waitFor()
  await click('Schließen')
  await add('Second Reminder', email.toUpperCase())
  const catalog = await api('letters')
  const trash = catalog.threads.filter((t) => t.trashed)
  assert.equal(trash.length, 2)
  assert.equal(catalog.threads.filter((t) => !t.trashed).length, 1)
  await api('letters/trash', { id: trash[0].messages[0].id, restore: true })
  const [first] = (await api('workspace')).config.senderRules
  await api('sender-rule', {
    action: 'remove',
    id: first.id,
    previous: first,
    ids: [],
  })
  await add('Third Reminder')
  assert.equal(
    (await api('letters')).threads.filter((t) => t.trashed).length,
    1,
  )
  console.log(
    'Chat input, targeted sender rule, automatic import, restore and removal OK',
  )
  await add('Booking Winter', 'trio@agentur.de')
  await add('Presse', 'kontakt@agentur.de')
  await add('Booking Sommer', 'info@andere.de')
  await p.reload()
  await p
    .locator('.row')
    .filter({ hasText: 'Booking Winter' })
    .first()
    .click({ button: 'right' })
  await p.getByRole('menuitem', { name: 'Absenderregel erstellen' }).click()
  await p.getByLabel('Feld 1').selectOption('domain')
  await p.getByText('2 passende Mails · 2 Absender').waitFor()
  await click('Bedingung hinzufügen')
  await p.getByLabel('Wert 2').fill('Booking')
  await p.getByText('1 passende Mail · 1 Absender').waitFor()
  await click('Neuer Ordner')
  await p.getByLabel('Ordnername').fill('Konzertanfragen')
  await click('Erstellen und auswählen')
  await p.getByLabel(/1 passenden Verlauf/).check()
  await p.locator('.senderRule summary').click()
  await p
    .locator('.senderRule')
    .screenshot({ path: 'test-results/rule-combined.png' })
  await p.setViewportSize({ width: 390, height: 844 })
  await p
    .locator('.senderRule')
    .screenshot({ path: 'test-results/rule-mobile.png' })
  assert(
    await p
      .locator('.senderRule')
      .evaluate((el) => el.scrollWidth === el.clientWidth),
  )
  await p.setViewportSize({ width: 1366, height: 840 })
  await click('Aktivieren und verschieben')
  await p.getByText(/Regel aktiviert/).waitFor()
  await click('Schließen')
  await add('booking Neu', 'duo@agentur.de')
  await add('booking Falsch', 'info@sub.agentur.de')
  const data = await api('letters')
  const folder = data.folders.find((f) => f.name === 'Konzertanfragen')
  assert.deepEqual(
    data.threads
      .filter((t) => t.folder === folder.id)
      .flatMap((t) => t.messages.map((m) => m.subject))
      .sort(),
    ['Booking Winter', 'booking Neu'],
  )
  await p.locator('.folderMenu > button').click()
  await click('Mailregeln')
  await p.getByTitle('Regel bearbeiten').click()
  await p.getByLabel('Zielordner', { exact: true }).selectOption('3')
  await click('Regel speichern')
  await p.getByText('Regel gespeichert.').waitFor()
  await click('Schließen')
  await p.getByTitle('Regel bearbeiten').filter({ hasText: 'Archiv' }).waitFor()
  await add('Booking Test', 'act@agentur.de')
  assert.equal(
    (await api('letters')).threads.find((t) =>
      t.messages.some((m) => m.subject === 'Booking Test'),
    ).folder,
    3,
  )
  const { folder: unused } = await api('letters/folders', {
    name: 'Noch leer',
    parent: -1,
  })
  const [original] = (await api('workspace')).config.senderRules
  await api('sender-rule', {
    action: 'edit',
    id: original.id,
    previous: original,
    rule: { ...original, folder: unused.id },
    ids: [],
  })
  await assert.rejects(
    api('letters/folders', { id: unused.id, remove: true }),
    /409/,
  )
  const outside = data.threads
    .flatMap((t) => t.messages)
    .find((m) => m.subject === 'Presse')
  await assert.rejects(
    api('sender-rule', {
      action: 'once',
      rule: { ...original, folder: 4 },
      ids: [outside.id],
    }),
    /409/,
  )
  console.log(
    'Combined sender domain + subject, new folder, existing and future messages, rule editing OK',
  )
} catch (e) {
  await p.screenshot({ path: 'test-results/sender-failure.png' })
  throw e
} finally {
  await browser.close()
}

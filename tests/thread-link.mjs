import { launch } from './browser.mjs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { connectGroups, groupLetters } from '../server/conversations.mjs'

const first = {
  id: 9,
  stamp: '2026-11-08',
  messageId: 'old',
  email: 'band@example.org',
  refs: [],
  subject: 'Anfrage Licht',
}
const newer = {
  ...first,
  id: 2,
  messageId: 'new',
  stamp: '2026-12-03',
  subject: 'Gig mit Licht',
}
const next = {
  ...first,
  id: 12,
  messageId: 'follow',
  stamp: '2026-12-05',
  refs: ['new'],
}
const other = {
  ...first,
  id: 11,
  messageId: 'other',
  stamp: '2026-12-04',
  subject: 'Material',
}
const original = groupLetters([next, first, other, newer])
assert.equal(original.length, 3)
const edges = [
  { source: 2, target: 9 },
  { source: 9, target: 11 },
]
const merged = connectGroups(original, edges)
assert.equal(merged.length, 1)
assert.deepEqual(
  merged[0].group.map((m) => m.id),
  [9, 2, 11, 12],
)
assert.equal(connectGroups(original, edges.slice(1)).length, 2)
assert.equal(connectGroups(original, []).length, 3)
assert.equal(connectGroups(groupLetters([other, newer]), edges).length, 2)
const root = process.env.BUCKO_ORIGIN
assert.match(root, /^http:\/\/127\.0\.0\.1:\d+$/)
const { browser, page: p } = await launch()
try {
  p.setDefaultTimeout(6000)
  const click = (name) =>
    p.getByRole('button', { name, exact: true }).first().click()
  const post = (path, data) =>
    p.evaluate(
      async ({ path, data }) => {
        const r = await fetch('/api/' + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        })
        return r.status
      },
      { path, data },
    )
  const threads = async () =>
    (await (await p.request.get(root + '/api/letters')).json()).threads
  await p.goto(root)
  await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
  await p
    .getByLabel('Passwort', { exact: true })
    .fill(process.env.BUCKO_PASSWORD)
  await click('Anmelden')
  await p.locator('.listtitle').waitFor()
  const token = randomUUID().slice(0, 8)
  const old = 'Anfrage ' + token,
    recent = 'Gig ' + token
  for (const [i, subject] of [old, recent].entries()) {
    const raw = [
      'From: Moon <' + token + '@example.org>',
      'To: venue@example.org',
      'Subject: ' + subject,
      'Message-ID: <' + randomUUID() + '@example.org>',
      'Date: ' + new Date(Date.now() - (2 - i) * 60000).toUTCString(),
      '',
      'Wir sind die Band Moon. ' + token,
    ].join('\r\n')
    assert.equal(
      await post('import', { source: Buffer.from(raw).toString('base64') }),
      200,
    )
  }
  const before = (await threads()).filter((t) =>
    t.messages.some((m) => m.subject.includes(token)),
  )
  assert.equal(before.length, 2)
  const older = before.find((t) => t.messages[0].subject === old)
  assert.equal(
    await post('letters/organize', {
      id: older.id,
      owner: older.owner,
      tag: 'confirmation',
    }),
    200,
  )
  await p.reload()
  const row = (s) => p.locator('.rows .row').filter({ hasText: s })
  await row(old).click({ button: 'right' })
  await p.getByRole('menuitem', { name: 'Mit Verlauf verbinden' }).click()
  const choice = p.locator('.connectChoices button').first()
  assert.match(await choice.innerText(), /Gleiche Kontaktadresse/)
  await p.getByLabel('Kontakt, Betreff oder Datum suchen').fill(token)
  assert.ok((await choice.innerText()).includes(recent))
  await choice.click()
  await p
    .locator('.connectForm')
    .screenshot({ path: 'test-results/connect.png' })
  await click('Verbinden')
  await p.locator('.connectDialog').waitFor({ state: 'detached' })
  await row(recent).locator('.threadBadge').waitFor()
  await p.reload()
  await row(recent).click()
  assert.equal(await row(old).count(), 0)
  const combined = (await threads()).find((t) =>
    t.messages.some((m) => m.subject === old),
  )
  assert.equal(combined.messages.length, 2)
  assert.equal(combined.connections.length, 1)
  assert.equal(
    await post('letters/connect', {
      ...combined.connections[0],
      left: [1],
      right: [2],
      disconnect: false,
    }),
    409,
  )
  await p
    .locator(
      '.conversationActions .threadInfo[aria-label="Verbindungen verwalten"]',
    )
    .click()
  await click('Trennen')
  await row(old).waitFor()
  const restored = (await threads()).find((t) =>
    t.messages.some((m) => m.subject === old),
  )
  assert.equal(restored.messages.length, 1)
  assert.equal(restored.manual, true)
  assert.equal(restored.tag, 'confirmation')
  console.log(
    'Connection, replies, stale selection, reload, undo and tag preservation OK',
  )
} finally {
  await browser.close()
}

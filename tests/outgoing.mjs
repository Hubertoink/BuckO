import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import PostalMime from 'postal-mime'
import { outgoing, composeMail, smtpHost } from '../server/outgoing.mjs'
import { readText } from '../server/media.mjs'
import { decode } from '../server/organize.mjs'
import { library } from '../server/library.mjs'
import { launch } from './browser.mjs'

const from = 'club@example.org'
const mail = { host: 'imap.strato.de', user: from }
assert.equal(smtpHost(mail), 'smtp.strato.de')
assert(!smtpHost({ ...mail, host: 'imap.example.org' }))
const draft = {
  id: randomUUID(),
  sent: false,
  to: 'act@example.org',
  cc: 'a@example.org',
  bcc: 'hidden@example.org',
  subject: 'Re: Termine',
  body: 'Mail und Video',
  html: '<ul><li><p>01.10.</p></li><li><div>02.10.</div></li></ul><a href="https://wrong.example/">https://youtu.be/mock</a> <a>act@example.org</a><img src="bad"><a href="javascript:bad">More</a>',
}
const { raw, envelope } = await composeMail(draft, from, {
  messageId: '<abc@example.org>',
  refs: ['<prior@example.org>'],
})
assert.deepEqual(envelope.to, [draft.to, draft.cc, draft.bcc])
assert(!raw.toString().includes(draft.bcc))
const parsed = await new PostalMime().parse(raw)
const sent = await decode(raw)
assert.deepEqual(sent.detail.toList, [draft.to])
assert.deepEqual(sent.detail.ccList, [draft.cc])
assert.deepEqual(sent.detail.recipients, [draft.to, draft.cc])
assert(!JSON.stringify(sent.detail).includes(draft.bcc))
assert.equal(parsed.inReplyTo, '<abc@example.org>')
assert.match(parsed.references, /prior@example.org/)
assert.match(parsed.html, /href="mailto:act@example.org"/)
assert.match(parsed.html, /href="https:\/\/youtu.be\/mock"/)
assert.doesNotMatch(parsed.html, /wrong|javascript|<img/)
assert.match(
  readText(parsed.html)
    .map((x) => x.text)
    .join(''),
  /• 01.10.\s+• 02.10./,
)
await assert.rejects(
  composeMail({ ...draft, subject: 'Test\r\nBcc: other@example.org' }, from),
)
console.log(
  'MIME structure, Bcc, reply references, links and Outlook lists verified',
)
if (process.env.BUCKO_MOCK_WEB) {
  assert.equal(process.env.PGHOST, '127.0.0.1')
  const db = new pg.Client()
  await db.connect()
  const query = (sql, params) => db.query(sql, params)
  try {
    for (const table of ['bucko_workspace', 'mail_dispatch', 'contacts'])
      await query(
        'CREATE TEMP TABLE ' +
          table +
          ' (LIKE public.' +
          table +
          ' INCLUDING ALL)',
      )
    await query(
      'CREATE TEMP TABLE letters (fingerprint text primary key, sent boolean, data jsonb)',
    )
    const oldData = {
      recipients: sent.detail.recipients,
      runs: sent.detail.runs,
    }
    await query('INSERT INTO letters VALUES ($1,true,$2)', [
      'sent:' + sent.key,
      oldData,
    ])
    const lib = library({ db, changed: () => {} })
    const client = {
      mailbox: { exists: 1 },
      search: async () => [9],
      fetchAll: async (ids, request) => {
        assert.equal(ids, '9')
        assert.deepEqual(request.headers, ['From', 'Message-ID', 'To', 'Cc'])
        return [
          {
            headers: Buffer.from(
              'From: ' +
                from +
                '\r\nMessage-ID: ' +
                parsed.messageId +
                '\r\nTo: ' +
                draft.to +
                '\r\nCc: ' +
                draft.cc +
                '\r\n\r\n',
            ),
          },
        ]
      },
    }
    const cursor = { validity: 'Sent:1' }
    assert.equal(await lib.repairRecipients(client, cursor, cursor), 0)
    assert.deepEqual((await query('select data from letters')).rows[0].data, {
      ...oldData,
      toList: [draft.to],
      ccList: [draft.cc],
    })
    console.log('Legacy sent recipients recovered by headers only')
    await query('INSERT INTO bucko_workspace(id,state) VALUES(1,$1)', [
      { drafts: [draft] },
    ])
    let attempts = 0
    let send = () => ({ rejected: [] })
    const dispatch = outgoing({
      query,
      letters: { save: async (m) => assert.equal(m.to, draft.to) },
      check: assert.ok,
      transport: () => ({
        sendMail: async () => {
          attempts++
          return send()
        },
      }),
      copy: async () => true,
    })
    const args = { action: 'send', confirmed: true, from, draft }
    await assert.rejects(dispatch({ mail }, { ...args, confirmed: false }))
    assert.equal(
      (
        await dispatch(
          { mail },
          { ...args, draft: { ...draft, subject: 'stale' } },
        )
      ).status,
      'stale',
    )
    assert.equal(attempts, 0)
    send = () => {
      throw Object.assign(Error('rejected'), { responseCode: 550 })
    }
    assert.equal((await dispatch({ mail }, args)).status, 'failed')
    send = () => ({ rejected: [] })
    const outcomes = await Promise.all([
      dispatch({ mail }, args),
      dispatch({ mail }, args),
    ])
    assert.equal(
      outcomes.filter((x) => x.status === 'sent' && x.saved && x.copied).length,
      1,
    )
    assert.equal((await dispatch({ mail }, args)).status, 'already')
    assert.equal(attempts, 2)
    await query('TRUNCATE pg_temp.mail_dispatch')
    send = () => {
      throw Error('uncertain')
    }
    assert.equal((await dispatch({ mail }, args)).status, 'unknown')
    assert.equal((await dispatch({ mail }, args)).status, 'unknown')
    assert.equal(attempts, 3)
    console.log(
      'Confirmation, exact draft, rejected, concurrent and uncertain deliveries verified',
    )
  } finally {
    await db.end()
  }
  const { browser, page: p } = await launch()
  const click = (name) =>
    p.getByRole('button', { name, exact: true }).first().click()
  const root = 'http://127.0.0.1:4897'
  p.setDefaultTimeout(5800)
  try {
    let submitted = 0
    await p.route('**/api/workspace**', async (r) => {
      const response = await r.fetch()
      const data = await response.json()
      if (data.config)
        Object.assign(data.config, { smtpHost: 'smtp.strato.de', user: from })
      await r.fulfill({ response, json: data })
    })
    await p.route('**/api/outgoing', async (r) => {
      const req = r.request().postDataJSON()
      assert.equal(req.confirmed, true)
      const state = await (await p.request.get(root + '/api/workspace')).json()
      assert.deepEqual(
        state.state.drafts.find((x) => x.id === req.draft.id),
        req.draft,
      )
      assert.match(req.draft.html, /href="mailto:act@example.org"/)
      submitted++
      await r.fulfill({
        json:
          submitted === 1
            ? { status: 'failed' }
            : { status: 'sent', saved: true, copied: true },
      })
    })
    await p.setViewportSize({ width: 1400, height: 840 })
    await p.goto(root)
    await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
    await p
      .getByLabel('Passwort', { exact: true })
      .fill(process.env.BUCKO_PASSWORD)
    await click('Anmelden')
    await p.locator('.rows[aria-busy=false] .row').first().waitFor()
    const first = await p.locator('.rows .row').first().innerText()
    await click('Bookings')
    await p.route('**/api/review?**', async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 750))
      await r.continue()
    })
    await p.locator('nav button').first().click()
    assert.equal(
      await p.locator('.rows .row').first().innerText({ timeout: 400 }),
      first,
    )
    await p.waitForTimeout(920)
    assert.equal(await p.locator('.rows .row').first().innerText(), first)
    await click('Neue Nachricht')
    const editor = p.locator('.writeBody')
    await p.locator('#to').fill('act@example.org')
    await p.locator('#subject').fill('Outbox check')
    await editor.fill(
      'Hoi,\nKontakt act@example.org und https://youtu.be/test.',
    )
    await editor.locator('a[href="mailto:act@example.org"]').waitFor()
    await editor.locator('a[href="https://youtu.be/test"]').waitFor()
    await editor.press('End')
    await editor.pressSequentially(' Bitte')
    assert.match(await editor.innerText(), /test\. Bitte$/)
    await click('Entwurf verwerfen')
    await p.locator('.mailDecision').getByText('Abbrechen').click()
    await p.locator('#subject').press('Enter')
    assert.equal(submitted, 0)
    await click('Entwurf speichern')
    await p.locator('.listtitle .menu>button').click()
    await click('Entwürfe')
    const row = p
      .locator('.draftRow')
      .filter({ hasText: 'Outbox check' })
      .first()
    await row.locator('.row').click()
    await editor.locator('a[href="mailto:act@example.org"]').waitFor()
    await p.waitForTimeout(360)
    await p.screenshot({ path: 'test-results/send-editor.png' })
    await click('Senden')
    await click('Zurück zum Entwurf')
    assert.equal(submitted, 1)
    assert.match(await editor.innerText(), /Bitte/)
    await p.evaluate(() => {
      window.slide = false
      const animate = Element.prototype.animate
      Element.prototype.animate = function (frames, opts) {
        if (
          this.classList.contains('draftWindow') &&
          frames.at(-1)?.transform?.includes('translateX')
        )
          window.slide = true
        return animate.call(this, frames, opts)
      }
    })
    await p
      .getByRole('button', { name: 'Senden', exact: true })
      .dblclick({ delay: 25 })
    await p.locator('.composer').waitFor({ state: 'detached' })
    assert.equal(submitted, 2)
    assert.equal(await p.evaluate(() => window.slide), true)
    assert.equal(await row.count(), 0)
    await click('Neue Nachricht')
    await p.locator('#subject').fill('Outbox check')
    await click('Entwurf speichern')
    await row.hover()
    await row.locator('.trashRow').click()
    await click('Verwerfen')
    await row.waitFor({ state: 'detached' })
    console.log(
      'Stable navigation, editor links, draft discard and simulated delivery verified',
    )
  } finally {
    await browser.close()
  }
}

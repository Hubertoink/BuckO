import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import PostalMime from 'postal-mime'
import { launch } from './browser.mjs'
import { composeMail } from '../server/outgoing.mjs'
import { pruneImages } from '../server/draft-images.mjs'
import { decode } from '../server/organize.mjs'

const from = 'club@example.org'
const draft = {
  id: randomUUID(),
  to: 'test@example.org',
  subject: 'Bild',
  body: '',
}
const id = randomUUID()
const img = '<img src="/api/draft-images/' + draft.id + '/' + id + '">'
const content = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+YQb1YQAAAABJRU5ErkJggg==',
  'base64',
)
const resolve = async (_, params) => {
  assert.deepEqual(params, [draft.id, id])
  return { rows: [{ mime: 'image/png', content }] }
}
async function verify(d, query, bytes) {
  const { raw } = await composeMail(d, from, {}, query)
  const mail = await new PostalMime().parse(raw)
  assert.equal(mail.attachments.length, 1)
  const [file] = mail.attachments
  assert.equal(file.disposition, 'inline')
  assert.deepEqual(Buffer.from(file.content), bytes)
  assert.ok(mail.html.includes('cid:' + file.contentId.slice(1, -1)))
  assert.doesNotMatch(mail.html, /api\/draft|blob:|data:image/)
  assert.equal((await decode(raw)).detail.files[0].image, 'image/png')
  return mail
}
const sent = await verify({ ...draft, html: img + img }, resolve, content)
assert.equal(sent.text.trim(), '[Bild]')
assert.equal(sent.html.match(/<img /g).length, 2)
await assert.rejects(
  composeMail({ ...draft, html: img }, from, {}, async () => ({ rows: [] })),
)
await assert.rejects(
  composeMail({ ...draft, id: randomUUID(), html: img }, from, {}, resolve),
)
await assert.rejects(
  composeMail(
    { ...draft, html: '<img src="https://example.org/i.png">' },
    from,
    {},
    resolve,
  ),
)
console.log('Image only, inline MIME, ownership and missing image checks OK')

const live = !!process.env.BUCKO_MOCK_WEB
const root = 'http://127.0.0.1:4897'
const { browser, page: p } = await launch()
const db = live ? new pg.Client() : null
const click = (name) =>
  p.getByRole('button', { name, exact: true }).first().click()
const editor = p.locator('.writeBody:visible')
p.setDefaultTimeout(4500)
try {
  if (live) {
    assert.equal(process.env.PGHOST, '127.0.0.1')
    await db.connect()
    await p.goto(root)
    await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
    await p
      .getByLabel('Passwort', { exact: true })
      .fill(process.env.BUCKO_PASSWORD)
    await click('Anmelden')
    await p.route('**/api/draft-images', async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 300))
      await r.continue()
    })
  }
  await click(live ? 'Neue Nachricht' : 'Antworten')
  if (live) await p.locator('#to').fill(draft.to)
  await p.locator('#subject').fill('Bildtest')
  await editor.fill('ABCDEF')
  await editor.press('Home')
  for (let i = 0; i < 3; i++) await editor.press('ArrowRight')
  await editor.evaluate(async (el) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#775aab'
    ctx.fillRect(0, 0, 1280, 720)
    const png = await new Promise((r) => canvas.toBlob(r))
    const dt = new DataTransfer()
    dt.items.add(new File([png], 'image.png', { type: 'image/png' }))
    el.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      }),
    )
  })
  await editor.locator('img').waitFor()
  await editor.locator('img').evaluate((i) => i.decode())
  if (live) {
    assert.ok(
      await p.getByRole('button', { name: 'Entwurf speichern' }).isDisabled(),
    )
    await p.keyboard.type('X')
  }
  await p.getByText('Bild wird gespeichert …').waitFor({ state: 'hidden' })
  assert.match(await editor.innerHTML(), /^ABC<img [^>]+>X?DEF$/)
  if (!live) {
    await editor.press('Control+z')
    assert.equal(await editor.locator('img').count(), 0)
    await editor.press('Control+y')
    await editor.locator('img').waitFor()
    const html = await p.evaluate(
      () =>
        JSON.parse(localStorage.getItem('bucko.study.1')).state.drafts[0].html,
    )
    assert.match(html, /data:image\/png;base64/)
  } else {
    await click('Entwurf speichern')
    await p.waitForTimeout(1200)
    const query = (sql, params) => db.query(sql, params)
    const {
      rows: [{ state }],
    } = await query('select state from bucko_workspace where id=1')
    const saved = state.drafts.find((x) => x.subject === 'Bildtest')
    assert.match(saved.html, /^ABC<img [^>]+>XDEF$/)
    assert.match(saved.html, /data-bytes="\d+"/)
    assert.doesNotMatch(saved.html, /blob:|base64/)
    const {
      rows: [{ content }],
    } = await query('select content from draft_images where draft=$1', [
      saved.id,
    ])
    const parsed = await verify(saved, query, content)
    assert.match(parsed.html, /ABC<img src="cid:[^>]+>XDEF/)
    await query(
      "UPDATE draft_images SET created_at=now()-interval '2 days' WHERE draft=$1",
      [saved.id],
    )
    await pruneImages(query)
    await p.reload()
    await p.locator('.listtitle .menu>button').click()
    await click('Entwürfe')
    await p
      .locator('.draftRow')
      .filter({ hasText: 'Bildtest' })
      .first()
      .locator('.row')
      .click()
    await editor.locator('img').evaluate((i) => i.decode())
    assert.equal(
      await editor.locator('img').evaluate((i) => i.naturalWidth),
      1280,
    )
    assert.ok(await editor.evaluate((el) => el.clientWidth >= el.scrollWidth))
  }
  console.log(
    live
      ? 'Local upload, ongoing typing, saved draft, cleanup, reload and MIME roundtrip OK'
      : 'Screenshot paste, undo/redo and local persistence OK',
  )
} finally {
  await browser.close()
  await db?.end()
}

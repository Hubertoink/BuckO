import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { launch } from './browser.mjs'
import { composeMail } from '../server/outgoing.mjs'
import { uploadImage } from '../server/draft-images.mjs'
import PostalMime from 'postal-mime'
import pg from 'pg'

const live = !!process.env.BUCKO_MOCK_WEB
const db = live ? new pg.Client() : null
const { page: p, browser } = await launch()
const click = (name) =>
  p.getByRole('button', { name, exact: true }).first().click()
const title = 'Artwork ' + randomUUID().slice(0, 6)
const errors = []
p.on('pageerror', (err) => errors.push(err))
p.setDefaultTimeout(15000)
try {
  await p.setViewportSize({ width: 1440, height: 910 })
  if (live) {
    assert.equal(process.env.PGHOST, '127.0.0.1')
    await db.connect()
    await p.goto('http://127.0.0.1:4897')
    await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
    await p
      .getByLabel('Passwort', { exact: true })
      .fill(process.env.BUCKO_PASSWORD)
    await click('Anmelden')
  }
  await click('Mail-Design')
  await click('Vorlage anlegen')
  await p.locator('.mdEditor label input').first().fill(title)
  await p.getByLabel('Text des Bausteins').fill('Live')
  await click('Baustein')
  await click('Flux')
  const word = p.getByLabel('Schriftzug', { exact: true })
  await word.fill('BASS')
  await click('Pausieren')
  await p.getByLabel('Seitenverhältnis').selectOption('1')
  await click('Übernehmen')
  const png = p.locator('.mdPaper img[alt="BASS"]')
  await png.evaluate((i) => i.decode())
  assert.equal(
    await png.evaluate((i) => i.naturalHeight),
    Math.round((live ? 1080 : 760) / 3),
  )
  await click('Motiv bearbeiten · PNG')
  assert.equal(await word.inputValue(), 'BASS')
  await word.fill('Cancel')
  await click('Abbrechen')
  assert.equal(await png.count(), 1)
  await click('Baustein')
  await click('Grain Flow')
  await p.getByLabel('Bildformat').selectOption('1')
  await click('Übernehmen')
  const gif = p.locator('.mdPaper img[alt="Grain Flow"]')
  await gif.evaluate((i) => i.decode())
  const count = await gif.evaluate(async (i) => {
    const data = await (await fetch(i.src)).arrayBuffer()
    const decoder = new ImageDecoder({ data, type: 'image/gif' })
    await decoder.tracks.ready
    const frames = decoder.tracks.selectedTrack.frameCount
    async function pixels(frameIndex) {
      const { image } = await decoder.decode({ frameIndex })
      const c = document.createElement('canvas')
      const ctx = c.getContext('2d')
      ctx.drawImage(image, 0, 0)
      image.close()
      return c.toDataURL()
    }
    const different = (await pixels(0)) !== (await pixels(frames / 2))
    decoder.close()
    return different ? frames : 0
  })
  assert.equal(count, live ? 40 : 28)
  console.log(
    'Animated frames',
    count,
    'bytes',
    await gif.getAttribute('data-bytes'),
  )
  await p.waitForTimeout(1000)
  await p.reload()
  await click('Mail-Design')
  await click(title)
  await gif.evaluate((i) => i.decode())
  await png.evaluate((i) => i.decode())
  if (live) {
    await p.locator('nav button').first().click()
    await click('Neue Nachricht')
    await p.locator('#to').fill('test@example.org')
    await p.locator('.writeBody:visible').press('Control+Home')
    await p.keyboard.type('/vorlage')
    await p.keyboard.press('Enter')
    await click(title)
    await p.locator('.writeBody:visible img[alt="Grain Flow"]').waitFor()
    await p.locator('#subject').fill(title)
    await click('Entwurf speichern')
    await p.waitForTimeout(1200)
    const query = (sql, args) => db.query(sql, args)
    const {
      rows: [{ state }],
    } = await query('select state from bucko_workspace where id=1')
    const saved = state.drafts.find((d) => d.subject === title)
    const { raw } = await composeMail(saved, 'venue@example.org', {}, query)
    const mail = await new PostalMime().parse(raw)
    const file = mail.attachments.find((f) => f.mimeType === 'image/gif')
    assert.ok(mail.html.includes(file.contentId.slice(1, -1)))
    assert.ok(mail.attachments.some((f) => f.mimeType === 'image/png'))
    assert.doesNotMatch(mail.html, /\/api\/|<canvas|<script/)
    await assert.rejects(
      uploadImage(query, assert.ok, {
        draft: randomUUID(),
        data: Buffer.from(file.content).toString('base64'),
      }),
    )
  }
  assert.deepEqual(errors, [])
  console.log(
    'PNG, GIF, cancel and reload OK',
    live ? 'including private SMTP content IDs' : 'in demo',
  )
} finally {
  await browser.close()
  await db?.end()
}

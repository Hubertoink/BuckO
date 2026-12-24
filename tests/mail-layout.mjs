import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { launch } from './browser.mjs'
import { decode } from '../server/organize.mjs'
import { composeMail } from '../server/outgoing.mjs'
import { recoverLayout, mailLayout } from '../server/mail-layout.mjs'

const id = randomUUID().slice(0, 8)
const html =
  '<!doctype html><html><head><style>.download{background-color:#384bad;color:white;font-weight:bold;display:inline-block;padding:16px;border-radius:6px;width:300px}body{font-family:Arial} .row{display:none}</style></head>' +
  '<body bgcolor="#292929" style="color:#fff;margin:0"><table width="100%" cellpadding="0"><tr><td align="center">' +
  '<table width="600" cellspacing="0"><tr><td style="padding:22px;text-align:center">' +
  '<img src="cid:logo" alt="Logo" width="48"><h2>Dateien für den Konzertabend</h2><p>17 Dateien mit insgesamt 83 MB</p>' +
  '<a class="download" href="https://files.example.org/get?x=1&amp;y=2" onclick="alert(1)">Zum Download gehen</a></td></tr>' +
  '<tr><td style="padding:24px;border-top:1px solid #444">Pressefotos und Plakate</td></tr></table></td></tr></table>' +
  '<a href="https://example.org"><img src="cid:web" width="15" height="15">Website</a>' +
  '<img width="1" height="1" src="https://tracker.example.org/pixel"><script>window.called=true</script><iframe src="https://tracker.example.org"></iframe>' +
  '<div style="background-image:url(https://tracker.example.org/other);position:fixed;inset:0"><a href="javascript:alert(1)">Test</a></div></body></html>'
const source = Buffer.from(
  [
    'From: Sender <file@example.org>',
    'To: venue@example.org',
    'Subject: Download ' + id,
    'Message-ID: <' + id + '@example.org>',
    'Date: ' + new Date().toUTCString(),
    'MIME-Version: 1.0',
    'Content-Type: multipart/related; boundary=TEST',
    '',
    '--TEST',
    'Content-Type: text/html; charset=utf-8',
    '',
    html,
    '--TEST',
    'Content-Type: image/png; name=website.png',
    'Content-ID: <web>',
    'Content-Disposition: inline',
    'Content-Transfer-Encoding: base64',
    '',
    readFileSync('server/mail-website.png').toString('base64'),
    '--TEST',
    'Content-Type: image/png; name=Promo.png',
    'Content-ID: <logo>',
    'Content-Disposition: inline',
    'Content-Transfer-Encoding: base64',
    '',
    readFileSync('src-tauri/icons/icon.png').toString('base64'),
    '--TEST',
    'Content-Type: image/png; name=Preview-with-a-very-long-name-for-small-devices-and-very-little-space.png',
    'Content-Disposition: attachment',
    'Content-Transfer-Encoding: base64',
    '',
    readFileSync('src-tauri/icons/32x32.png').toString('base64'),
    '--TEST--',
    '',
  ].join('\r\n'),
)
const m = await decode(source)
assert.equal(m.detail.files.length, 3)
assert.ok(m.detail.files[2].explicitAttachment)
assert.ok(m.detail.layout.auto)
assert.ok(m.detail.layout.external)
assert.equal(mailLayout('<p>Hallo.</p>'), false)
const client = {
  connect: async () => {},
  mailboxOpen: async (folder, opts) => {
    assert.equal(folder, 'INBOX')
    assert.ok(opts.readOnly)
    return { uidValidity: 15 }
  },
  fetchOne: async (uid, fields, opts) => {
    assert.equal(uid, '22')
    assert.ok(opts.uid)
    return fields.size ? { size: source.length } : { source }
  },
  close: () => {},
}
const row = { uid: 22, validity: '15', fingerprint: m.key }
assert.deepEqual(await recoverLayout(client, row, decode), m.detail.layout)
assert.equal(
  await recoverLayout(client, { ...row, validity: '14' }, decode),
  null,
)
assert.equal(
  await recoverLayout(client, { ...row, fingerprint: 'different' }, decode),
  null,
)

const { browser, page: p } = await launch()
try {
  const root = 'http://127.0.0.1:4897'
  const requests = []
  p.on('request', (req) => {
    if (req.url().includes('tracker.example.org')) requests.push(req.url())
  })
  p.setDefaultTimeout(7500)
  await p.setViewportSize({ width: 1520, height: 950 })
  await p.goto(root)
  await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
  await p
    .getByLabel('Passwort', { exact: true })
    .fill(process.env.BUCKO_PASSWORD)
  await p.getByRole('button', { name: 'Anmelden' }).click()
  await p.locator('.listtitle').waitFor()
  const importMail = (raw) =>
    p.evaluate(
      async (source) =>
        (
          await fetch('/api/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ source }),
          })
        ).status,
      raw.toString('base64'),
    )
  assert.equal(await importMail(source), 200)
  await p.locator('.row').filter({ hasText: id }).first().click()
  const area = p.locator('.mailLayout')
  const download = area.getByRole('link', { name: 'Zum Download gehen' })
  await download.waitFor()
  assert.equal(await download.getAttribute('target'), '_blank')
  assert.equal(
    await download.getAttribute('href'),
    'https://files.example.org/get?x=1&y=2',
  )
  assert.equal(
    await download.evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(56, 75, 173)',
  )
  assert.equal(await area.locator('a[href]').count(), 2)
  assert.equal(
    await area.locator('script, iframe, [onclick], [src^="http"]').count(),
    0,
  )
  await area
    .locator('img')
    .evaluateAll((imgs) => Promise.all(imgs.map((el) => el.decode())))
  assert.equal(await area.locator('img').count(), 2)
  assert.match(await area.locator('a img').getAttribute('src'), /\/0\/preview$/)
  assert.equal(await p.locator('.imageStrip button').count(), 2)
  assert.match(await p.locator('.attachmentCount').innerText(), /2 Anhänge/)
  assert.match(
    await p.locator('.imageStrip img').first().getAttribute('src'),
    /\/1\/preview$/,
  )
  assert.equal(await p.evaluate(() => window.called), undefined)
  assert.deepEqual(requests, [])
  await p.getByRole('button', { name: 'Originalfarben anzeigen' }).click()
  await p.getByRole('button', { name: 'Dunkle Ansicht anzeigen' }).click()
  await area.screenshot({ path: 'test-results/rich-test.png' })
  await p.getByRole('button', { name: 'Textansicht', exact: true }).click()
  await p.locator('.richMail .smartLink').first().waitFor()
  await p.reload()
  await p.locator('.row').filter({ hasText: id }).first().click()
  const textMode = p.getByRole('button', { name: 'HTML-Ansicht', exact: true })
  await textMode.waitFor()
  assert.equal(await area.count(), 0)
  const firstCard = p.locator('.conversation .mailCard').first()
  await firstCard.hover()
  await firstCard.locator('.sourceMail').click()
  const original = p.locator('.mailModal')
  await original
    .getByRole('button', { name: 'HTML-Ansicht', exact: true })
    .click()
  await original.locator('.mailLayout').waitFor()
  await original.getByRole('button', { name: 'Mail schließen' }).click()
  await original.waitFor({ state: 'detached' })
  await download.waitFor()
  console.log('Text view after reload and synchronized original-mail view OK')
  await download.waitFor()
  await p.setViewportSize({ width: 1030, height: 720 })
  await p.waitForTimeout(300)
  assert.ok(await area.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  console.log('HTML mail, switching, inline image, layout recovery, privacy OK')
  await p.locator('.imageStrip button').first().click()
  const viewer = p.getByRole('dialog', { name: 'Bildvorschau' })
  await viewer.waitFor()
  await p.waitForTimeout(300)
  const metrics = () =>
    viewer.evaluate((el) =>
      [
        ...el.querySelectorAll(
          '.viewerHeading button, .viewerControls :is(button,a)',
        ),
      ].map((button) => {
        const { x, y, width, height } = button.getBoundingClientRect()
        return [x, y, width, height]
      }),
    )
  const picture = viewer.locator('.viewerStage > img')
  assert.equal(
    await viewer.evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgba(0, 0, 0, 0)',
  )
  for (const [width, height] of [
    [1030, 720],
    [375, 680],
    [700, 360],
  ]) {
    await p.setViewportSize({ width, height })
    await picture.evaluate((el) => el.decode())
    const before = await metrics()
    const first = await picture.boundingBox()
    assert.ok(first.width > 32 && first.height < height)
    await viewer.getByRole('button', { name: 'Nächstes Bild' }).click()
    await picture.evaluate((el) => el.decode())
    assert.equal((await picture.boundingBox()).width, 32)
    assert.deepEqual(await metrics(), before)
    assert.match(
      await viewer.locator('a').getAttribute('download'),
      /^Preview-/,
    )
    await p.keyboard.press('ArrowLeft')
    await picture.evaluate((el) => el.decode())
    assert.deepEqual(await metrics(), before)
    assert.equal(
      await viewer.locator('a').getAttribute('download'),
      'Promo.png',
    )
  }
  const downloadButton = viewer.getByRole('link', {
    name: 'Bild herunterladen',
  })
  const url = root + (await downloadButton.getAttribute('href'))
  const glyph = downloadButton.locator('.downloadGlyph')
  await p.route(url, (r) => r.abort(), { times: 1 })
  await downloadButton.click()
  await viewer.locator('[data-phase=error]').waitFor()
  assert.equal(
    await glyph.evaluate((el) => getComputedStyle(el).animationName),
    'none',
  )
  let transfers = 0
  await p.route(url, async (r) => {
    transfers++
    await new Promise((resolve) => setTimeout(resolve, 500))
    await r.continue()
  })
  const received = p.waitForEvent('download')
  await downloadButton.click()
  await viewer.locator('[data-phase=loading]').waitFor()
  await downloadButton.evaluate((el) => el.click())
  await p.keyboard.press('ArrowRight')
  assert.equal(await downloadButton.getAttribute('data-phase'), null)
  await p.keyboard.press('ArrowLeft')
  assert.equal(await downloadButton.getAttribute('download'), 'Promo.png')
  const saved = await received
  assert.equal(transfers, 1)
  assert.equal(saved.suggestedFilename(), 'Promo.png')
  assert.deepEqual(
    readFileSync(await saved.path()),
    readFileSync('src-tauri/icons/icon.png'),
  )
  await viewer.locator('[data-phase=done]').waitFor()
  assert.equal(
    await glyph.evaluate((el) => getComputedStyle(el).animationName),
    'downloadJump',
  )
  await p.waitForTimeout(850)
  assert.equal(
    await glyph
      .locator('.downloadFill svg')
      .last()
      .evaluate((el) => getComputedStyle(el).opacity),
    '1',
  )
  await viewer.locator('[data-phase=done]').waitFor({ state: 'detached' })
  console.log(
    'Download bytes, error, retry, duplicate guard, slide switch and success feedback OK',
  )
  await p.keyboard.press('Escape')
  await viewer.waitFor({ state: 'detached' })
  console.log(
    'Fixed lightbox controls, desktop and mobile, keyboard and download target OK',
  )
  const socialMail = async (subject) =>
    (
      await composeMail(
        {
          to: 'venue@example.org',
          subject,
          body: 'Hallo',
          html:
            'Hallo' +
            ['website', 'instagram', 'facebook']
              .map(
                (key) =>
                  `<a data-block="social" data-icon="${key}" href="https://example.org">${key}</a>`,
              )
              .join(''),
        },
        'club@example.org',
      )
    ).raw
  const icons = 'Icons ' + id
  const explicit = 'Attachment ' + id
  assert.equal(await importMail(await socialMail(icons)), 200)
  const attached = (await socialMail(explicit))
    .toString()
    .replace('Content-Disposition: inline', 'Content-Disposition: attachment')
  assert.equal(await importMail(Buffer.from(attached)), 200)
  const { threads } = await (await p.request.get(root + '/api/letters')).json()
  const files = (subject) =>
    threads.flatMap((t) => t.messages).find((m) => m.subject === subject).files
  assert.deepEqual(files(icons), [])
  assert.deepEqual(
    files(explicit).map((f) => f.name),
    ['website.png'],
  )
  console.log('Social link icons hidden, explicit attachment preserved')
} finally {
  await browser.close()
}

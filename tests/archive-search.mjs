import { launch } from './browser.mjs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { findMail, folderHits } from '../server/mail-search.mjs'

const group = Array.from({ length: 86 }, (_, id) => ({
  id,
  stamp: new Date(2023, 1, id + 1).toISOString(),
  sent: id % 2 === 1,
  subject: 'Silver Shaped by Water',
  files: [],
  runs: [{ text: 'Fête in Köln' }],
  to: 'act@example.org',
}))
const list = [{ id: 1, group }]
const artists = [
  { name: 'Quiet Comet', email: 'ACT@example.org' },
  { name: 'Removed Act', email: 'act@example.org', deleted: true },
]
const catalogue = {
  threads: [
    {
      id: 2,
      folder: 0,
      group: [
        { ...group[0], email: 'act@example.org' },
        { ...group[1], to: 'act@example.org' },
      ],
    },
  ],
  trash: [],
}
assert.equal(
  folderHits(catalogue, 0, 'quiet comet', artists).get(2),
  group[1].id,
)
assert.equal(
  folderHits(catalogue, 2, 'quiet comet', artists).get(2),
  group[1].id,
)
assert.equal(folderHits(catalogue, 3, 'quiet comet', artists).size, 0)
assert.equal(findMail(catalogue.threads, 'quiet comet', 0, artists).total, 2)
assert.equal(findMail(catalogue.threads, 'Removed Act', 0, artists).total, 0)
assert.equal(findMail(list, 'silver shape by water').total, 86)
assert.equal(findMail(list, 'silver shape by water').rows[0].sent, true)
assert.equal(findMail(list, 'fete koln', 80).rows.length, 6)
assert.equal(findMail(list, 'other').total, 0)
console.log('Archive search, sent mail, normalization and pagination OK')
if (process.env.BUCKO_MOCK_WEB) {
  const { browser, page: p } = await launch()
  const root = 'http://127.0.0.1:4897'
  const click = (name) =>
    p.getByRole('button', { name, exact: true }).first().click()
  p.setDefaultTimeout(9000)
  try {
    await p.setViewportSize({ width: 1400, height: 840 })
    await p.goto(root)
    await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
    await p
      .getByLabel('Passwort', { exact: true })
      .fill(process.env.BUCKO_PASSWORD)
    await click('Anmelden')
    await p.locator('.listtitle').waitFor()
    const post = async (path, data) => {
      const r = await p.request.post(root + '/api/' + path, {
        data,
        headers: { Origin: root },
      })
      assert.equal(r.status(), 200)
      return r.json()
    }
    const get = async (path) =>
      (await p.request.get(root + '/api/' + path)).json()
    await post('settings', { key: 'mock', autoAI: false, fullHistory: false })
    const token = randomUUID()
    const source = Buffer.from(
      [
        'From: Act <act@example.org>',
        'To: venue@example.org',
        'Subject: Silver Shaped by Water',
        'Message-ID: <' + token + '@example.org>',
        'Date: Sat, 06 May 2023 15:10:00 +0200',
        'Content-Type: text/plain; charset=utf-8',
        '',
        'Archivprobe ' + token,
      ].join('\r\n'),
    ).toString('base64')
    await post('import', { source })
    const row = (await post('find', { term: token, offset: 0 })).rows[0]
    await post('review', { action: 'archived', id: row.id })
    const original = await post('settings', {
      autoAI: true,
      fullHistory: false,
    })
    assert(!original.fullHistory && original.historyRemaining >= 1)
    const archived = async () =>
      (await get('review?archived=1&one=' + row.id))[0]
    assert.notEqual((await archived()).analysis.source, 'KI')
    await p.route('**/api/check-key', (r) =>
      r.fulfill({ json: { status: 'ok' } }),
    )
    await p.reload()
    await click('Suche öffnen')
    await p
      .getByPlaceholder('Bands, Nachrichten und Termine')
      .fill('Silver Shape by Water')
    await p.locator('.mailSearchHit').first().waitFor()
    await p.screenshot({ path: 'test-results/find-archive.png' })
    await p.locator('.mailSearchHit').first().click()
    await p.locator('.mailModal .sourceCard .richMail').waitFor()
    await click('Mail schließen')
    await click('Schließen')
    await click('Einstellungen')
    await click('KI & Routinen')
    const select = p.getByLabel('Zeitraum für die KI')
    assert.equal(await select.inputValue(), 'recent')
    await select.selectOption('all')
    await select.scrollIntoViewIfNeeded()
    await p.screenshot({ path: 'test-results/ai-history.png' })
    await click('Einstellungen speichern')
    await p.getByText('Einstellungen gespeichert.').waitFor()
    for (let n = 0; n < 40 && (await archived()).analysis.source !== 'KI'; n++)
      await p.waitForTimeout(200)
    assert.equal((await archived()).analysis.source, 'KI')
    const saved = await post('settings', { autoAI: true })
    assert.equal(saved.fullHistory, true)
    await p.reload()
    await click('Einstellungen')
    await click('KI & Routinen')
    assert.equal(await select.inputValue(), 'all')
    await select.selectOption('recent')
    await click('Einstellungen speichern')
    await p.getByText('Einstellungen gespeichert.').waitFor()
    assert.equal((await get('workspace')).config.fullHistory, false)
    assert.equal((await archived()).analysis.source, 'KI')
    console.log(
      'Search to exact archived mail and opt-in historical AI processing OK',
    )
    await post('settings', { autoAI: false })
    for (let i = 0; i < 103; i++) {
      const source = Buffer.from(
        [
          'From: Sample <artist' + i + '@example.org>',
          'To: venue@example.org',
          'Subject: Pagination ' + token + ' ' + i,
          'Message-ID: <' + token + '-' + i + '@example.org>',
          'Date: ' + new Date().toUTCString(),
          '',
          'Test mail ' + i,
        ].join('\r\n'),
      ).toString('base64')
      await post('import', { source })
    }
    await p.reload()
    await p.setViewportSize({ width: 1024, height: 760 })
    await click('Ordner durchsuchen')
    await p.getByLabel('In diesem Ordner suchen').fill('Pagination ' + token)
    await p.locator('.folderSearch small').filter({ hasText: '100+' }).waitFor()
    await click('Filtern und sortieren')
    const popup = p.locator('.tabs .options')
    await popup.getByText('Alle Filter entfernen').waitFor()
    assert((await popup.boundingBox()).x >= 0)
    assert.equal(
      (await popup.locator('.mailCounter').first().innerText()).replace(
        /\s/g,
        '',
      ),
      '103/103',
    )
    await p.keyboard.press('Escape')
    await click('Weitere Nachrichten')
    await p.locator('.folderSearch small').filter({ hasText: '103' }).waitFor()
    assert.equal(await p.locator('.mailRow').count(), 103)
    console.log('Folder filter totals across pages OK')
  } finally {
    await browser.close()
  }
}

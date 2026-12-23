import assert from 'node:assert/strict'
import { launch } from './browser.mjs'
import { mailPreview } from '../server/library.mjs'

assert.equal(
  mailPreview([
    { text: 'Hoi Alex,\n\nBis bald!\n\n' },
    { quoted: true, text: 'Am Samstag schrieb Peter:\n> Alte Mail' },
  ]),
  'Bis bald!',
)
assert.equal(
  mailPreview(
    [{ quoted: true, text: 'Nicht anzeigen' }],
    [{ name: 'Foto.png' }],
  ),
  'Foto.png',
)
assert.equal(
  mailPreview([{ text: 'Hey,\n\nWir kommen\n um 20 Uhr.\n-- \nName' }]),
  'Wir kommen um 20 Uhr.',
)

const { browser, page: p } = await launch()
try {
  p.setDefaultTimeout(4500)
  await p.setViewportSize({ width: 1400, height: 860 })
  const click = (name) =>
    p.getByRole('button', { name, exact: true }).first().click()
  const panel = p.locator('.draftWindow:visible')
  const editor = panel.locator('.writeBody')
  const tabs = p.locator('.draftTab')
  const rows = p.locator('.mailRow .row')
  await rows.first().waitFor()
  assert.ok((await rows.first().locator('.mailExcerpt').innerText()).trim())
  await click('Antworten')
  await editor.fill('Notiz eins')
  assert.ok((await editor.boundingBox()).height >= 330)
  await p.locator('.replySnippet').click()
  await p.locator('.replyScroll').waitFor()
  await click('Bezugsnachricht einklappen')
  const first = await p.locator('#to').inputValue()
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'test-results/dock.png' })
  const pos = await panel.boundingBox()
  assert.ok(pos.x > 600 && Math.abs(pos.y + pos.height - 860) < 1)
  const [zoom, close] = await Promise.all(
    ['Vergrößern', 'Schließen'].map((name) =>
      panel.getByRole('button', { name, exact: true }).boundingBox(),
    ),
  )
  assert.ok(zoom.x + zoom.width <= close.x)
  await rows.nth(1).click()
  await tabs.first().waitFor()
  assert.equal(await panel.count(), 0)
  await click('Antworten')
  await editor.fill('Notiz zwei')
  assert.notEqual(await p.locator('#to').inputValue(), first)
  await click('Minimieren')
  assert.equal(await tabs.count(), 2)
  const activeSection = () => p.locator('nav button.on').innerText()
  await click('Bookings')
  await p.goBack()
  await rows.nth(1).waitFor()
  assert.match(await activeSection(), /Posteingang/)
  assert.match(
    await p.locator('.row.current').first().innerText(),
    /Blue Hours/,
  )
  await p.goBack()
  await p
    .locator('.row.current')
    .filter({ hasText: 'Velvet Static' })
    .first()
    .waitFor()
  await p.goForward()
  await p
    .locator('.row.current')
    .filter({ hasText: 'Blue Hours' })
    .first()
    .waitFor()
  await p.goForward()
  await p.locator('nav button.on').filter({ hasText: 'Bookings' }).waitFor()
  await click('Kalender')
  await click('Artists')
  await p.goBack()
  await p.locator('nav button.on').filter({ hasText: 'Kalender' }).waitFor()
  await p.goBack()
  await p.locator('nav button.on').filter({ hasText: 'Bookings' }).waitFor()
  assert.equal(await tabs.count(), 2)
  await tabs.first().locator('button').first().click()
  assert.equal(await editor.innerText(), 'Notiz eins')
  assert.equal(await p.locator('#to').inputValue(), first)
  await click('Vergrößern')
  assert.ok((await panel.boundingBox()).width > pos.width)
  await click('Kontakt auswählen · An')
  await p.getByPlaceholder('Kontakt suchen').press('Escape')
  await p.getByPlaceholder('Kontakt suchen').waitFor({ state: 'hidden' })
  assert.equal(await panel.count(), 1)
  await editor.press('Escape')
  await tabs.nth(1).waitFor()
  await p.setViewportSize({ width: 390, height: 770 })
  await tabs.nth(1).locator('button').first().click()
  assert.equal(await editor.innerText(), 'Notiz zwei')
  const mobile = await panel.boundingBox()
  assert.ok(mobile.x >= 0 && mobile.x + mobile.width <= 390 && mobile.y >= 0)
  await click('Schließen')
  assert.equal(await tabs.count(), 1)
  await tabs.first().locator('button').first().click()
  assert.equal(await editor.innerText(), 'Notiz eins')
  console.log(
    'Mail preview, outside click, parallel replies, navigation, contact picker, Escape and mobile dock OK',
  )
} finally {
  await browser.close()
}

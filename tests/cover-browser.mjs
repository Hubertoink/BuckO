// Optional network integration test, only on the local disposable test DB.
import { launch } from './browser.mjs'
import assert from 'node:assert/strict'
const root = 'http://127.0.0.1:4897'
assert.equal(process.env.BUCKO_ORIGIN, root)
const { browser, page: p } = await launch()
const click = (name) =>
  p.getByRole('button', { name, exact: true }).first().click()
p.setDefaultTimeout(16000)
try {
  await p.setViewportSize({ width: 1400, height: 840 })
  await p.goto(root)
  await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
  await p
    .getByLabel('Passwort', { exact: true })
    .fill(process.env.BUCKO_PASSWORD)
  await click('Anmelden')
  await click('Artists')
  const act = p.locator('.gallery .coverWrap').filter({ hasText: 'Kraftwerk' })
  if (!(await act.count())) {
    await click('Band anlegen')
    await p.getByLabel('Bandname', { exact: true }).fill('Kraftwerk')
    const toggle = p.locator('.researchChoice input')
    if (await toggle.count()) await toggle.uncheck()
    await click('Band speichern')
    await p.waitForTimeout(800)
  }
  await act.locator('.portrait').click()
  await click('Quellen & Zuordnung')
  const search = p.locator('.webCover button').filter({ hasText: /suchen/ })
  if (await search.count()) await search.click()
  await p.locator('.coverReview summary').click()
  await click('Als Bandbild verwenden')
  const img = p.locator('.profile img[src*="/web?"]').first()
  await img.waitFor()
  await p.waitForFunction(
    () =>
      document.querySelector('.profile img[src*="/web?"]')?.naturalWidth >= 240,
  )
  const source = await img.getAttribute('src')
  assert.equal((await fetch(root + source)).status, 401)
  await p.screenshot({ path: 'test-results/v5-webCover.png' })
  await click('Ausblenden')
  await p.locator('.profile .livePhoto').waitFor()
  await click('Webcover wieder anzeigen')
  await img.waitFor()
  await p.locator('.artistSources .windowClose').first().click()
  await p
    .locator('.profile .coverPicker input')
    .setInputFiles('src-tauri/icons/icon.png')
  await p.locator('.profile img[src*="/covers/"]:not([src*="/web?"])').waitFor()
  await p.locator('.profile .coverWrap').hover()
  await click('Automatisches Cover verwenden')
  await img.waitFor()
  await p.reload()
  await click('Artists')
  await act.locator('img[src*="/web?"]').waitFor()
  console.log(
    'Private cover, hide, restore, custom priority and persistence OK',
  )
} finally {
  await browser.close()
}

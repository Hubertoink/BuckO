import { launch } from './browser.mjs'
const { browser, page } = await launch()
for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [390, 844],
]) {
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/inbox' + width + '.png' })
}
await page.setViewportSize({ width: 1366, height: 820 })
await page.getByText('Kalender', { exact: true }).click()
await page.waitForTimeout(500)
await page.screenshot({ path: 'test-results/calendar.png' })
await browser.close()

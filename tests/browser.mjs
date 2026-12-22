import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
export async function launch() {
  const browser = await chromium.launch(
    existsSync(chromium.executablePath()) ? {} : { channel: 'msedge' },
  )
  const page = await browser.newPage()
  page.on('pageerror', (err) => console.error(err))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  return { browser, page }
}

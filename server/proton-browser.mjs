// Anonymous EPK worker. Google listings use bounded HTTP requests only.
import { googleFolder, readGoogleFolder } from './google-drive.mjs'
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const bundled = '/app/.epk-browser'
const folder = await mkdtemp(join(tmpdir(), 'bucko-drive-'))
const browser = await chromium.launch({
  executablePath: existsSync(bundled + '/chromium')
    ? bundled + '/chromium'
    : process.env.BUCKO_CHROMIUM || '/usr/bin/chromium',
  env: {
    HOME: folder,
    LD_LIBRARY_PATH: bundled + '/lib',
    PATH: '/usr/bin:/bin',
  },
  args: ['--disable-gpu', '--disable-dev-shm-usage', '--no-zygote'],
  downloadsPath: folder,
})
try {
  const p = await browser.newPage({ locale: 'de-DE', serviceWorkers: 'block' })
  p.setDefaultTimeout(14000)
  const allowed = (raw) => {
    const u = new URL(raw)
    return (
      u.protocol === 'https:' &&
      !u.port &&
      (u.hostname === 'drive.proton.me' ||
        /^[a-z0-9-]+-storage\.proton\.me$/.test(u.hostname))
    )
  }
  await p
    .context()
    .route('**/*', (r) =>
      allowed(r.request().url()) ? r.continue() : r.abort(),
    )
  await p.context().routeWebSocket('**/*', (ws) => ws.close())
  const share = await new Promise((resolve) => process.once('message', resolve))
  async function emit({ name, bytes, hint }) {
    let thumbnail
    if (/\.(png|jpe?g|gif|webp)$/i.test(name)) {
      const blank = await browser.newPage()
      try {
        const encoded = await blank.evaluate(async (data) => {
          const img = await createImageBitmap(
            new Blob([Uint8Array.fromBase64(data)]),
          )
          const ratio = Math.min(1, 512 / Math.max(img.width, img.height))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(img.width * ratio))
          canvas.height = Math.max(1, Math.round(img.height * ratio))
          const ctx = canvas.getContext('2d')
          ctx.fillStyle = '#888'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          img.close()
          return canvas.toDataURL('image/jpeg', 0.78).split(',')[1]
        }, bytes.toString('base64'))
        thumbnail = Buffer.from(encoded, 'base64')
      } catch {
      } finally {
        await blank.close()
      }
    }
    await new Promise((resolve, reject) =>
      process.send({ name, bytes, thumbnail, hint }, (e) =>
        e ? reject(e) : resolve(),
      ),
    )
  }
  if (googleFolder(share)) {
    const { skipped } = await readGoogleFolder(share, emit)
    process.send({ done: true, skipped })
  } else {
    await p.goto(share, { waitUntil: 'domcontentloaded' })
    let count = 0,
      total = 0,
      skipped = 0,
      folders = 0
    const rows = p.getByRole('row').filter({
      has: p.getByRole('button', { name: 'Herunterladen', exact: true }),
    })
    const queue = [[]]
    const readName = (r) => {
      const cell = r.querySelectorAll('td')[2]
      return (
        cell?.querySelector('.sr-only')?.textContent || cell?.textContent || ''
      )
    }
    async function scan(path) {
      if (path.length) await p.reload({ waitUntil: 'domcontentloaded' })
      for (const step of path) {
        const row = rows.filter({ hasText: step }).first()
        await row.waitFor()
        if ((await row.evaluate(readName)) !== step)
          throw Error('Folder unavailable')
        await row.locator('td').first().dblclick()
        await rows
          .filter({ hasText: step })
          .first()
          .waitFor({ state: 'detached' })
      }
      await rows.first().waitFor()
      const list = await rows.evaluateAll((rs) =>
        rs.map((r) => ({
          name:
            r.querySelectorAll('td')[2]?.querySelector('.sr-only')
              ?.textContent ||
            r.querySelectorAll('td')[2]?.textContent ||
            '',
          directory: r.textContent.includes('--Herunterladen'),
          size: r.textContent
            .match(/([\d.,]+)\s*(KB|MB|GB)Herunterladen/i)
            ?.slice(1),
        })),
      )
      for (const [i, entry] of list.entries()) {
        const { name, directory, size } = entry
        if (directory) continue
        if (
          !/\.(?:png|jpe?g|gif|webp|pdf|txt|md)$/i.test(name) ||
          count >= 24 ||
          (size &&
            (size[1] === 'GB' ||
              (size[1] === 'MB' && parseFloat(size[0].replace(',', '.')) > 32)))
        ) {
          skipped++
          continue
        }
        try {
          const row = rows.nth(i)
          if ((await row.evaluate(readName)) !== name) throw Error()
          const [download] = await Promise.all([
            p.waitForEvent('download'),
            row
              .getByRole('button', { name: 'Herunterladen', exact: true })
              .click(),
          ])
          const stream = await download.createReadStream()
          const chunks = []
          let length = 0
          for await (const part of stream) {
            length += part.length
            if (length > 32 * 1024 * 1024 || total + length > 150 * 1024 * 1024)
              throw Error()
            chunks.push(part)
          }
          if (!length) throw Error()
          const bytes = Buffer.concat(chunks)
          await emit({ name, bytes })
          total += length
          count++
          await download.delete()
        } catch {
          skipped++
        }
      }
      for (const [i, entry] of list.entries()) {
        if (!entry.directory) continue
        if (
          path.length >= 3 ||
          folders >= 8 ||
          /audio|songs?|musik|demo|tracks?|recordings?|proberaum|videos?|hörproben/i.test(
            entry.name,
          )
        ) {
          skipped++
          continue
        }
        folders++
        queue.push([...path, entry.name])
      }
    }
    while (queue.length) await scan(queue.shift())
    process.send({ done: true, skipped })
  }
} finally {
  await browser.close()
  await rm(folder, { recursive: true, force: true })
  process.disconnect()
}

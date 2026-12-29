import { readArtistPage, siteTarget } from './artist-pages.mjs'
import { download } from './web-covers.mjs'
import { imageInfo } from './media.mjs'
import { withResizer } from './material-photos.mjs'

const asset = /\.(?:png|jpe?g|gif|webp|pdf|txt)$/i
export async function readWebKit(raw, read = download, resize = withResizer) {
  const page = await readArtistPage({ url: raw }, read)
  const host = new URL(page.page).hostname.replace(/^www\./, '')
  if (page.pdf)
    return { files: [{ name: 'EPK.pdf', bytes: page.pdf }], skipped: 0 }
  const files = []
  let total = 0,
    skipped = 0
  const targets = page.urls.filter((url) => {
    const u = siteTarget(url)
    return (
      u && u.hostname.replace(/^www\./, '') === host && asset.test(u.pathname)
    )
  })
  const timeout = AbortSignal.timeout(60000)
  for (const url of targets.slice(0, 24)) {
    if (timeout.aborted || total >= 150 * 1024 * 1024) break
    try {
      const file = await read(
        url,
        'epk-file',
        AbortSignal.any([timeout, AbortSignal.timeout(10000)]),
      )
      const { bytes, mime } = file
      const name = decodeURIComponent(new URL(url).pathname.split('/').pop())
      total += bytes.length
      if (
        !bytes.length ||
        bytes.length > 32 * 1024 * 1024 ||
        total > 150 * 1024 * 1024
      )
        throw Error()
      const valid = /\.pdf$/i.test(name)
        ? mime === 'application/pdf' &&
          bytes.subarray(0, 5).toString() === '%PDF-'
        : /\.txt$/i.test(name)
          ? mime === 'text/plain'
          : mime.startsWith('image/') && imageInfo(bytes).image === mime
      if (!valid) throw Error()
      files.push({ name, bytes })
    } catch {
      skipped++
    }
  }
  if (files.some((f) => imageInfo(f.bytes).image)) {
    await resize(async (make) => {
      for (const file of files)
        if (imageInfo(file.bytes).image) {
          try {
            file.thumbnail = await make(file.bytes)
          } catch {}
        }
    }).catch(() => {})
  }
  return { files, skipped: Math.max(skipped, targets.length - files.length) }
}

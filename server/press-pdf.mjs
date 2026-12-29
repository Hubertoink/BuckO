import { getDocumentProxy, extractText, extractImages } from 'unpdf'
const parts = []
for await (const chunk of process.stdin) parts.push(chunk)
console.log = console.warn = () => {}
const doc = await getDocumentProxy(new Uint8Array(Buffer.concat(parts)), {
  isEvalSupported: false,
  useWasm: false,
  maxImageSize: 16000000,
  verbosity: 0,
})
if (doc.numPages > 40) throw Error('Too many pages')
// Decode separately from the text pass so a damaged image never loses text or links.
if (process.argv.includes('--photos')) {
  const photos = []
  const seen = new Set()
  let budget = 20 * 1024 * 1024
  for (let i = 1; i <= Math.min(doc.numPages, 5) && photos.length < 6; i++) {
    const page = await doc.getPage(i)
    const { width, height } = page.getViewport({ scale: 1 })
    const images = await extractImages(doc, i, { format: 'png' })
    for (const p of images) {
      if (photos.length >= 6) break
      if (
        p.width < 420 ||
        p.height < 220 ||
        p.data.length > budget ||
        p.bounds.width * p.bounds.height < width * height * 0.012 ||
        seen.has(p.data)
      )
        continue
      seen.add(p.data)
      budget -= p.data.length
      photos.push({
        width: p.width,
        height: p.height,
        data: Buffer.from(p.data).toString('base64'),
      })
    }
    page.cleanup()
  }
  process.stdout.write(JSON.stringify({ photos }))
} else await readText()
async function readText() {
  const links = new Set()
  function add(raw) {
    if (!raw || raw.length > 1024 || links.size >= 40) return
    try {
      const url = new URL(raw)
      if (
        /^https?:$/.test(url.protocol) &&
        !url.username &&
        !url.password &&
        url.hostname.includes('.')
      )
        links.add(url.href)
    } catch {}
  }
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    for (const a of await page.getAnnotations()) add(a.url)
  }
  const { text } = await extractText(doc)
  const excerpt = text.join('\n').slice(0, 20000)
  for (const m of excerpt.matchAll(/https?:\/\/[^\s<>"]+/gi))
    add(m[0].replace(/[.,;!?)]+$/, ''))
  process.stdout.write(JSON.stringify({ text: excerpt, links: [...links] }))
}

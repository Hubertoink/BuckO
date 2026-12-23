import { parse } from 'parse5'

// Keep display data separate from text used by search, replies and analysis.
// Keep only known elements and attributes. Styles are parsed and filtered by the reader.
const elements = new Set(
  'body div p span a img br hr table tbody thead tfoot tr th td caption h1 h2 h3 h4 h5 h6 blockquote center b strong em i font u s sub sup small pre code ul ol li section header footer main article'.split(
    ' ',
  ),
)
const discard = new Set(
  'head title script style noscript iframe object embed svg math video audio source canvas template input select button textarea base meta link'.split(
    ' ',
  ),
)
function destination(raw) {
  if (!raw || raw.length > 4096) return
  try {
    const u = new URL(raw)
    if (['http:', 'https:'].includes(u.protocol) && !u.username && !u.password)
      return u.href
    if (/^mailto:[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(raw)) return raw
  } catch {}
}
const cid = (value) =>
  String(value || '')
    .trim()
    .replace(/^<|>$/g, '')
export function mailLayout(html, attachments, files) {
  if (
    !html ||
    html.length > 512 * 1024 ||
    !/<(?:table|h[1-6]|img|style|strong|b|ul|ol)\b|\sstyle\s*=/i.test(html)
  )
    return false
  try {
    const document = parse(html)
    const page = document.childNodes.find((n) => n.tagName === 'html')
    const body = page.childNodes.find((n) => n.tagName === 'body')
    const head = page.childNodes.find((n) => n.tagName === 'head')
    const css = (head?.childNodes || [])
      .filter((n) => n.tagName === 'style')
      .map((n) => n.childNodes[0]?.value || '')
      .join('\n')
      .slice(0, 48000)
    const images = new Map()
    attachments?.forEach((a, i) => {
      if (a.contentId && files[i]?.image) images.set(cid(a.contentId), i)
    })
    let count = 0,
      tables = 0,
      styled = false,
      hasText = false,
      external = false
    function visit(n, depth) {
      if (++count > 5000 || depth > 50) throw Error('Layout limit')
      if (n.nodeName === '#text') {
        if (n.value.trim()) hasText = true
        return n.value.replaceAll('\0', '')
      }
      const tag = n.tagName
      if (
        !tag ||
        discard.has(tag) ||
        n.namespaceURI !== 'http://www.w3.org/1999/xhtml'
      )
        return
      const attrs = Object.fromEntries(n.attrs.map((a) => [a.name, a.value]))
      const style = attrs.style?.slice(0, 2048)
      if (tag === 'table') tables++
      if (
        attrs.bgcolor ||
        /(?:background|border-radius|text-align\s*:\s*center)/i.test(style)
      )
        styled = true
      const item = { tag: elements.has(tag) ? tag : 'span' }
      if (tag === 'a') item.href = destination(attrs.href)
      if (tag === 'img') {
        item.alt = attrs.alt?.trim().slice(0, 180)
        if (/^cid:/i.test(attrs.src))
          item.part = images.get(cid(attrs.src.slice(4)))
        if (item.part === undefined) {
          if (/^https?:|^\/\//i.test(attrs.src)) external = true
          if (
            !item.alt ||
            Number(attrs.width) <= 2 ||
            Number(attrs.height) <= 2
          )
            return
          return item.alt
        }
      }
      if (style) item.style = style
      if (css && attrs.class) item.classes = attrs.class.slice(0, 180)
      for (const key of [
        'bgcolor',
        'color',
        'align',
        'valign',
        'width',
        'height',
        'cellpadding',
        'cellspacing',
        'colspan',
        'rowspan',
        'border',
        'dir',
      ]) {
        if (attrs[key]) item[key] = attrs[key].slice(0, 40)
      }
      item.children = n.childNodes
        .map((child) => visit(child, depth + 1))
        .filter(Boolean)
      return item
    }
    const root = visit(body, 0)
    if (!hasText || !root) return false
    return {
      root,
      css,
      external,
      auto:
        tables > 1 ||
        (tables > 0 && (styled || !!css)) ||
        (styled && /<a\b/i.test(html)),
    }
  } catch {
    return false
  }
}

// Old inbox rows have no layout. Fetch only the matching original, read-only.
// Do not modify IMAP flags, re-import attachments or run analysis.
export async function recoverLayout(client, row, decode) {
  try {
    await client.connect()
    const box = await client.mailboxOpen('INBOX', { readOnly: true })
    if (String(box.uidValidity) !== row.validity) return null
    const uid = String(row.uid)
    const meta = await client.fetchOne(uid, { size: true }, { uid: true })
    if (!meta?.size || meta.size > 32 * 1024 * 1024) return null
    const message = await client.fetchOne(uid, { source: true }, { uid: true })
    if (!message?.source) return null
    const parsed = await decode(message.source)
    if (parsed.key !== row.fingerprint) return null
    return parsed.detail.layout
  } finally {
    client.close()
  }
}

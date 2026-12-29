import { mailLayout } from './mail-layout.mjs'
import { parseFragment } from 'parse5'
import { imageSize } from 'image-size'

const safe = (s, n = 512) =>
  String(s || '')
    .replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(0, n)
function web(value) {
  if (!value || value.length > 4096) return
  try {
    const u = new URL(/^www\./i.test(value) ? 'https://' + value : value)
    if (['https:', 'http:'].includes(u.protocol) && !u.username && !u.password)
      return u.href
  } catch {}
}

// A mail can supply text and explicit web links, never DOM nodes or remote images.
export function readText(html, plain = '') {
  const runs = []
  let size = 0,
    quoted = false
  function push(text, url) {
    if (!text || size >= 24000) return
    text = text.replaceAll('\0', '').slice(0, 24000 - size)
    if (!text) return
    const prev = runs.at(-1)
    if (prev && prev.url === url && !!prev.quoted === quoted) prev.text += text
    else runs.push({ text, url, ...(quoted ? { quoted: true } : {}) })
    size += text.length
  }
  function line(n = 1) {
    const last = runs.at(-1)?.text
    if (!last || /(?:^|\n)• $/.test(last)) return
    const len = last.match(/\n+$/)?.[0].length || 0
    if (len < n) push('\n'.repeat(n - len))
  }
  function walk(node, depth = 0, href) {
    if (size >= 24000 || depth > 90) return
    const tag = node.nodeName
    if (tag === '#text') {
      let text = node.value.replace(/\s+/g, ' ')
      if (!runs.length || /\s$/.test(runs.at(-1).text)) text = text.trimStart()
      push(text, href)
      return
    }
    if (
      [
        'script',
        'title',
        'head',
        'style',
        'template',
        'svg',
        'iframe',
        'object',
        'noscript',
        'form',
        'canvas',
        'video',
        'audio',
      ].includes(tag)
    )
      return
    const attr = (k) => node.attrs?.find((x) => x.name === k)?.value
    if (
      attr('hidden') !== undefined ||
      /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attr('style'))
    )
      return
    if (tag === 'br') {
      line(runs.at(-1)?.text.endsWith('\n') ? 2 : 1)
      return
    }
    const block = /^(p|blockquote|h[1-6])$/.test(tag)
      ? 2
      : /^(div|section|tr|li|table|hr|pre|article)$/.test(tag)
        ? 1
        : 0
    if (block) line(block)
    if (tag === 'li') push('• ')
    if (tag === 'a') href = web(attr('href'))
    if (tag === 'img' && href && attr('alt')) push(safe(attr('alt'), 90), href)
    const wasQuoted = quoted
    if (
      tag === 'blockquote' ||
      /gmail_quote|yahoo_quoted|divRplyFwdMsg|moz-cite-prefix/i.test(
        [attr('class'), attr('id')].join(' '),
      )
    )
      quoted = true
    const start = size
    for (const child of node.childNodes || []) walk(child, depth + 1, href)
    if (tag === 'a' && href && start === size)
      push(new URL(href).hostname, href)
    quoted = wasQuoted
    if (tag === 'td') push(' ')
    if (block) line(block)
  }
  if (html) walk(parseFragment(html.slice(0, 1024 * 1024)))
  if (!size || (!runs.some((x) => x.url) && size < plain.length * 0.45)) {
    runs.length = 0
    size = 0
    push(plain)
  }
  const rich = []
  for (const r of runs) {
    if (r.url) {
      rich.push(r)
      continue
    }
    let pos = 0
    for (const match of r.text.matchAll(
      /\b(?:https?:\/\/|www\.)[^\s<>"'«»]+/gi,
    )) {
      const text = match[0].replace(/[,.!?;:)\]}]+$/, '')
      const url = web(text)
      if (!url) continue
      if (match.index > pos) rich.push({ text: r.text.slice(pos, match.index) })
      rich.push({ text, url, ...(r.quoted ? { quoted: true } : {}) })
      pos = match.index + text.length
    }
    if (pos < r.text.length) rich.push({ text: r.text.slice(pos) })
  }
  return rich
}
// Expose the author's links separately. Keep the complete message for the reader.
export function authoredText(runs) {
  const text = runs.map((r) => r.text).join('')
  // Sender-first reply headers can contain both a sent date and the
  // original invitation. Neither belongs to the new author's statement.
  const senderFirst = text.search(
    /(?:^|\n)[^\n]{0,200}\S\s+(?:schrieb am|wrote on)\s+(?=[^\n]{0,100}\d)[^\n]{1,160}(?:\r?\n[^\n]{1,100})?:[ \t]*\r?(?=\n|$)/i,
  )
  const end = text.search(
    /(?:^|\n)[ \t]*(?:On\s[^\n]{1,420}(?:\n[^\n]{1,160})?\s+wrote\s*:|Am\s[^\n]{1,420}(?:\n[^\n]{1,160})?\s+schrieb[^\n]{0,180}:|(?:Von|From|Gesendet|Sent)\s*:|_{6,}|-{3,}\s*(?:Original|Weitergeleitet|Forwarded)|>|Begin forwarded message:)/i,
  )
  const boundary =
    senderFirst >= 0 && (end < 0 || senderFirst < end) ? senderFirst : end
  return text.slice(0, boundary < 0 ? text.length : boundary)
}
export function splitHistory(runs) {
  const text = runs.map((r) => r.text).join('')
  const boundary = runs.findIndex((r) => r.quoted)
  const authored = authoredText(boundary < 0 ? runs : runs.slice(0, boundary))
  return { authored, history: text.slice(authored.length).trim() }
}
// Some editors put the entire application inside a blockquote. Only relax
// the HTML marker for a self-contained original, never a reply or forward.
export function originalApplication(m, wrapper) {
  if (
    !wrapper?.length ||
    m.sent ||
    /^(re|aw|wg|fw|fwd)\s*:/i.test(m.subject?.trim())
  )
    return m.runs
  const [first, ...rest] = wrapper
  if (first.tag !== 'blockquote') return m.runs
  function nested(node, tags) {
    return (
      tags.includes(node.tag) ||
      node.children?.some((child) => nested(child, tags))
    )
  }
  // Only a single quoted section may contain links, without nested replies.
  if (
    first.children?.some((node) => nested(node, ['blockquote'])) ||
    rest.some((node) => nested(node, ['a']))
  )
    return m.runs
  const domain = m.email?.split('@')[1]?.toLowerCase()
  if (
    m.refs?.length &&
    !m.runs.some(
      (r) => r.url && new URL(r.url).hostname.replace(/^www\./, '') === domain,
    )
  )
    return m.runs
  const text = m.runs.map((r) => r.text).join('')
  if (
    !/^\s*(hallo|hey|liebe[rs]?|hi|moin|servus|guten|hello|dear|sehr geehrte)\b/i.test(
      text,
    ) ||
    authoredText(m.runs).length !== text.length ||
    /(?:^|\n)\s*(?:>|[-_]{2,}\s*(?:original|forward|weiter)|(?:von|from|an|to|betreff|subject)\s*:|.*(?:schrieb|wrote).*:\s*$)/im.test(
      text,
    )
  )
    return m.runs
  return m.runs.map(({ quoted, ...run }) => run)
}

export function authoredLinks(runs) {
  const limit = authoredText(runs).length
  let pos = 0
  return runs
    .filter((r) => {
      const start = pos
      pos += r.text.length
      return r.url && !r.quoted && start < limit
    })
    .slice(0, 60)
}
// A horizontal rule alone is not proof of a reply. Only include a footer
// that identifies the sender, and still stop at actual quotation markers.
export function artistRuns(runs, sender) {
  if (!sender) return runs
  const text = runs.map((r) => r.text).join('')
  const split = authoredText(runs).length
  const footer = text.slice(split).replace(/^\s*_{6,}[ \t]*\r?\n/, '')
  if (footer === text.slice(split)) return runs
  const own = authoredText([{ text: footer }])
  if (!own.toLowerCase().includes(sender.toLowerCase())) return runs
  // Keep offsets intact so link ownership can be checked against the HTML.
  let at = 0
  const start = text.indexOf('_', split)
  const end = start + text.slice(start).match(/^_+/)[0].length
  return runs.map((r) => {
    const offset = at
    at += r.text.length
    if (offset >= end || at <= start) return r
    return {
      ...r,
      text: r.text.replace(/_/g, (c, i) =>
        offset + i >= start && offset + i < end ? ' ' : c,
      ),
    }
  })
}

export function otherArtist(context) {
  // Narrow pre-filter for explicit recommendations. Applying as support
  // or introducing one's own live band is not a referral.
  const recommendation =
    /\b(?:vorschlag\w*|schlage?n? .{0,80}\bvor|empfehl\w*|recommend\w*|suggest\w*|vorgeschlagen)\b/i
  const another =
    /\b(?:(?:zweite\w*|weiter[e]\w*|andere\w*|2\.|second|another|other)\s+(?:act|band|support|artist)|(?:als|as)\s+(?:support(?:act)?|vorband|opening act))\b/i
  return recommendation.test(context) && another.test(context)
}

export function linkContext(runs, url) {
  const index = runs.findIndex((r) => r.url === url)
  if (index < 0) return ''
  let before = ''
  for (
    let i = index - 1;
    i >= 0 && !runs[i].url && !runs[i].quoted && before.length < 320;
    i--
  )
    before = runs[i].text + before
  return before
    .trim()
    .split(/\n\s*\n/)
    .at(-1)
    .slice(-320)
    .trim()
}
export function artistLinkFilter(messages, account) {
  const domains = new Set()
  const sentLinks = new Set()
  function own(address) {
    if (address?.includes('@'))
      domains.add(address.split('@').at(-1).toLowerCase())
  }
  own(account)
  const target = (url) => {
    const u = new URL(url)
    return (
      u.hostname.replace(/^www\./, '') +
      u.pathname.replace(/\/$/, '') +
      (u.searchParams.get('v') || '')
    )
  }
  for (const m of messages)
    if (m.sent) {
      own(m.email)
      for (const r of authoredLinks(m.runs)) sentLinks.add(target(r.url))
    }
  return (runs, sender, act, includeReferrals = false) => {
    runs = artistRuns(runs, sender)
    const links = authoredLinks(runs)
    if (sender) {
      const text = authoredText(
        runs.map((r) => (r.quoted ? { text: '\n> ' } : r)),
      )
      for (const match of text.matchAll(
        /\b(?:instagram|insta|ig)\s*[:·–-]?\s*@([a-z0-9_][a-z0-9_.]{0,29})\b/gi,
      )) {
        const handle = match[1]
        const root = sender.split('@')[1]?.split('.')[0]?.toLowerCase()
        const key = (s) => s?.toLowerCase().replace(/[^a-z0-9]/g, '')
        const identity = key(handle).replace(/(official|musik|music|band)$/, '')
        if (
          !includeReferrals && ![root, act, sender.split('@')[0]].some(
            (s) =>
              key(s)?.length >= 4 && [key(handle), identity].includes(key(s)),
          )
        )
          continue
        links.push({
          text: '@' + handle,
          url: 'https://www.instagram.com/' + handle + '/',
        })
      }
    }
    return links.filter(({ url }) => {
      const host = new URL(url).hostname
      return (
        (includeReferrals || !otherArtist(linkContext(runs, url))) &&
        (includeReferrals || !sentLinks.has(target(url))) &&
        ![...domains].some((d) => host === d || host.endsWith('.' + d))
      )
    })
  }
}
export function imageInfo(bytes) {
  try {
    const { type, width, height } = imageSize(bytes)
    const mime = { jpg: 'jpeg', png: 'png', webp: 'webp', gif: 'gif' }[type]
    if (mime && width && height && width * height <= 64000000)
      return { image: 'image/' + mime, width, height }
  } catch {}
  return {}
}
export function choosePhoto(files) {
  let winner,
    score = 0
  for (const f of files) {
    if (!f.image || f.width < 150 || f.height < 120 || f.width > f.height * 3)
      continue
    let rank = Math.min(3, Math.log2(f.width * f.height) / 7)
    if (/band|press|promo|photo|foto|portrait|live/i.test(f.name)) rank += 2
    if (/logo|banner|cover|artwork|signature|icon/i.test(f.name)) rank -= 3
    if (f.width > f.height * 1.1) rank += 2
    if (rank > score) {
      winner = f.part
      score = rank
    }
  }
  return winner
}
function ids(s) {
  return (String(s || '').match(/<[^<>\s]+>/g) || [])
    .slice(-50)
    .map((x) => safe(x).toLowerCase())
}
export function extract(parser, m) {
  const files = []
  function add(name, content, disposition) {
    if (!content) return
    const part = files.length
    const bytes = Buffer.from(content)
    const info = imageInfo(bytes)
    const filename =
      safe(name, 180).replace(/[\\/:*?"<>|]/g, '_') ||
      'Anhang-' + (part + 1) + '.' + (info.image?.split('/')[1] || 'bin')
    if (info.image && disposition === 'attachment')
      info.explicitAttachment = true
    files.push({ part, name: filename, size: bytes.length, ...info, bytes })
  }
  for (const f of m.attachments || []) add(f.filename, f.content, f.disposition)
  // Apple Mail splits a multipart/mixed letter around inline files. Outlook
  // also exposes those otherwise unnamed HTML continuations as ATT….htm.
  let partNumber = 0
  function collectContinuations(parent) {
    if (!parent?.childNodes) return
    let hasBody = false
    for (const node of parent.childNodes) {
      if (node.contentDisposition.parsed.value === 'attachment') continue
      collectContinuations(node)
      if (parent.contentType.multipart !== 'mixed') continue
      const type = node.contentType.parsed.value
      if (hasBody && type === 'text/html' && node.content)
        add(
          'ATT' + String(++partNumber).padStart(5, '0') + '.htm',
          node.content,
        )
      if (
        [
          'text/html',
          'text/plain',
          'multipart/alternative',
          'multipart/related',
        ].includes(type)
      )
        hasBody = true
    }
  }
  collectContinuations(parser.root)
  const runs = readText(m.html, m.text)
  const ccNames = new Map()
  const addresses = (entries = [], names) =>
    entries
      .flatMap((a) => a.group || [a])
      .flatMap((a) => {
        const email = safe(a.address, 256).toLowerCase()
        if (!email) return []
        const name = safe(a.name, 120)
        if (name && name.toLowerCase() !== email) names?.set(email, name)
        return [email]
      })
  const toList = addresses(m.to)
  const ccList = addresses(m.cc, ccNames)
  const messageId = ids(m.messageId)[0] || safe(m.messageId).toLowerCase()
  return {
    runs,
    files,
    layout: mailLayout(m.html, m.attachments, files),
    messageId,
    refs: [...new Set([...ids(m.inReplyTo), ...ids(m.references)])],
    toList,
    ccList,
    ccNames: ccNames.size ? Object.fromEntries(ccNames) : undefined,
    recipients: [...toList, ...ccList],
    recipientName: safe(m.to?.[0]?.name, 120),
  }
}

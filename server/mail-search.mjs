// Search stored mail locally, including unclassified and outgoing messages.
const plain = (value) =>
  String(value || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
export function matcher(term) {
  const words = plain(term).split(' ').filter(Boolean)
  const joined = words.join('')
  return (value) => {
    if (!joined) return false
    const text = plain(value)
    return (
      words.every((w) => text.includes(w)) ||
      text.replaceAll(' ', '').includes(joined)
    )
  }
}
function content(m, matches) {
  const text = m.runs
    .map((r) => r.text)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  const headers = [
    m.subject,
    m.email,
    m.sender,
    m.to,
    m.recipientName,
    ...(m.recipients || []),
    m.analysis?.band,
    m.analysis?.city,
    ...(m.analysis?.genres || []),
    ...(m.ruleHits || []).map((h) => h.tag),
    ...m.files.map((f) => f.name),
  ]
  return matches(headers.join(' ') + ' ' + text) ? text : null
}

// A folder lists conversations. Keep the newest matching message per row.
export function folderHits({ threads, trash }, folder, term) {
  const matches = matcher(term)
  const hits = new Map()
  for (const t of folder === 4 ? trash : threads) {
    if (folder !== 4 && folder !== 2 && t.folder !== folder) continue
    const m = t.group.findLast(
      (m) => (folder !== 2 || m.sent) && content(m, matches) !== null,
    )
    if (m) hits.set(t.id, m.id)
  }
  return hits
}
export function findMail(threads, term, offset = 0) {
  const matches = matcher(term)
  const hits = []
  for (const { group, id: thread } of threads)
    for (const m of group) {
      const text = content(m, matches)
      if (text !== null) hits.push({ thread, m, text })
    }
  hits.sort((a, b) => b.m.stamp.localeCompare(a.m.stamp) || b.m.id - a.m.id)
  const terms = term
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .sort((a, b) => b.length - a.length)
  return {
    total: hits.length,
    rows: hits.slice(offset, offset + 40).map(({ thread, m, text }) => {
      const body = text.toLowerCase()
      const at = terms.map((t) => body.indexOf(t)).find((i) => i >= 0) ?? 0
      const start = Math.max(0, at - 45)
      return {
        thread,
        message: m.id,
        id: m.inbound,
        sent: m.sent,
        stamp: m.stamp,
        sender: m.sent
          ? m.recipientName || m.to || m.recipients?.[0] || 'Gesendet'
          : m.sender || m.email,
        subject: m.subject,
        excerpt:
          (start ? '… ' : '') +
          text.slice(start, start + 150) +
          (text.length > start + 150 ? ' …' : ''),
      }
    }),
  }
}

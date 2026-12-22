export function day(date = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(
    date,
  )
}

// Skip stale requests for automatic band creation, never for import.
export function relevance(mail, analysis, now = new Date()) {
  const today = day(now)
  const received = new Date(mail.received)
  const old = Number.isFinite(+received) && now - received > 30 * 86400000
  const future = analysis.dates.some((d) => d >= today)
  const past = !!analysis.dates.length && !future
  const history = !future && (old || past)
  return { history, analyze: !old || future }
}
function parts(node) {
  if (!node || node.disposition === 'attachment') return []
  if (node.childNodes) return node.childNodes.flatMap(parts)
  return ['text/plain', 'text/html'].includes(node.type) ? [node] : []
}
async function largeMail(client, uid, meta, decode) {
  const msg = await decode(meta.headers)
  const candidates = parts(meta.bodyStructure)
  const part = candidates.find((p) => p.type === 'text/plain') ?? candidates[0]
  if (part) {
    const stream = await client.download(String(uid), part.part || '1', {
      uid: true,
      maxBytes: 256 * 1024,
    })
    if (stream.content) {
      const chunks = []
      for await (const chunk of stream.content) chunks.push(Buffer.from(chunk))
      const text = Buffer.concat(chunks).toString('utf8')
      msg.body = (
        part.type === 'text/html' ? text.replace(/<[^>]*>/g, ' ') : text
      )
        .replaceAll('\0', '')
        .trim()
        .slice(0, 24000)
    }
  }
  if (!msg.body)
    msg.body = '[Kein lesbarer Text · bitte Original im Postfach öffnen]'
  msg.detail.runs = [{ text: msg.body }]
  msg.detail.limited = true
  return msg
}
// High-water mark for new mail plus a descending UID cursor for historical mail.
// Only advance cursors after the data is durably stored. Replays are deduplicated.
export async function scanInbox(
  client,
  previous,
  decode,
  accept,
  checkpoint,
  folder = 'INBOX',
) {
  const started = Date.now()
  const box = await client.mailboxOpen(folder, { readOnly: true })
  const validity = String(box.uidValidity)
  const high = Number(box.uidNext) - 1
  const same = previous?.validity === validity
  const state = {
    validity,
    uid: same ? previous.uid : high,
    before: same ? (previous.before ?? previous.uid + 1) : high + 1,
    total: box.exists,
  }
  if (!box.exists) {
    await checkpoint({ ...state, uid: high, before: 0, remaining: 0 })
    return
  }
  if (state.before === 0 && state.uid >= high) {
    await checkpoint({ ...state, remaining: 0 })
    return
  }
  const ids = await client.search(
    state.before ? { all: true } : { uid: state.uid + 1 + ':' + high },
    { uid: true },
  )
  if (!Array.isArray(ids)) throw Error('UID')
  const recent = ids
    .filter((id) => id > state.uid && id <= high)
    .sort((a, b) => a - b)
  const older = ids
    .filter((id) => id < state.before && id <= state.uid)
    .sort((a, b) => b - a)
  state.remaining = recent.length + older.length
  await checkpoint({ ...state })
  for (const [list, back] of [
    [recent, false],
    [older, true],
  ]) {
    while (list.length) {
      const batch = list.splice(0, 50)
      const metadata = await client.fetchAll(
        batch.join(','),
        { size: true, internalDate: true, flags: true },
        { uid: true },
      )
      const byId = new Map(metadata.map((meta) => [meta.uid, meta]))
      for (const uid of batch) {
        const meta = byId.get(uid)
        if (meta) {
          const large = meta.size > 32 * 1024 * 1024
          const row = await client.fetchOne(
            String(uid),
            large ? { headers: true, bodyStructure: true } : { source: true },
            { uid: true },
          )
          if (row) {
            let m
            try {
              m = large
                ? await largeMail(client, uid, row, decode)
                : await decode(row.source)
            } catch {
              const fallback = await client.fetchOne(
                String(uid),
                { headers: true },
                { uid: true },
              )
              if (!fallback?.headers) throw Error('Header fetch failed')
              m = await decode(fallback.headers)
              m.body = '[Text nicht lesbar · bitte Original im Postfach öffnen]'
            }
            if (!Date.parse(m.received))
              m.received = new Date(
                meta.internalDate || Date.now(),
              ).toISOString()
            m.seen = meta.flags?.has('\\Seen') || false
            m.flagged = meta.flags?.has('\\Flagged') || false
            await accept(m, validity, uid, back)
          }
        }
        if (back) state.before = uid
        else state.uid = uid
        state.remaining--
      }
      await checkpoint({ ...state })
      if (back && state.remaining && Date.now() - started > 230000) return
    }
  }
  await checkpoint({ ...state, before: 0, uid: high, remaining: 0 })
}

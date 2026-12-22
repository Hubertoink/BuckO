import PostalMime from 'postal-mime'

export function address(value) {
  const mail = String(value || '')
    .trim()
    .toLowerCase()
  return /^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(mail) &&
    mail.length <= 254
    ? mail
    : ''
}

// Only request recipient fields. Older messages are indexed in small batches.
export async function collectSent(client, previous, own) {
  const folders = await client.list()
  const folder =
    folders.find((f) => f.specialUse === '\\Sent') ??
    folders.find((f) =>
      /^(sent( items| messages)?|gesendet(e (elemente|objekte|nachrichten))?)$/i.test(
        f.name,
      ),
    )
  if (!folder) return { state: { status: 'missing' }, contacts: [] }
  const box = await client.mailboxOpen(folder.path, { readOnly: true })
  const validity = folder.path + ':' + box.uidValidity
  const fresh = validity !== previous?.validity
  const latest = box.uidNext - 1
  const state = { validity, latest, before: 0, status: 'ok' }
  const contacts = new Map()
  if (box.exists && (fresh || previous.before || previous.latest !== latest)) {
    const ids = await client.search({ all: true }, { uid: true })
    if (!Array.isArray(ids)) throw Error('UID')
    const older = fresh ? ids : ids.filter((id) => id < previous.before)
    const newer = fresh ? [] : ids.filter((id) => id > previous.latest)
    const batch = [...older.slice(-200), ...newer.slice(0, 200)]
    if (older.length > 200) state.before = older.at(-200)
    if (newer.length > 200) state.latest = newer[199]
    if (batch.length) {
      const data = await client.fetchAll(
        batch.join(','),
        { headers: ['To', 'Cc', 'Bcc'] },
        { uid: true },
      )
      for (const row of data) {
        if (!row.headers) continue
        const m = await new PostalMime().parse(row.headers)
        const recipients = [...(m.to || []), ...(m.cc || []), ...(m.bcc || [])]
        for (const entry of recipients.flatMap((r) => r.group || [r])) {
          const mail = address(entry.address)
          if (!mail || mail === address(own)) continue
          const label = String(entry.name || '')
            .replaceAll('\0', '')
            .trim()
            .slice(0, 120)
          if (!contacts.has(mail) || label) contacts.set(mail, label)
        }
      }
    }
  }
  return {
    folder: folder.path,
    state,
    contacts: [...contacts].map(([address, label]) => ({ address, label })),
  }
}

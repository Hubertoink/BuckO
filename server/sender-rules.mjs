import { address } from './contacts.mjs'
import { decode, digest } from './organize.mjs'

export const mailboxId = (mail) =>
  mail ? digest(mail.host.toLowerCase() + '\n' + mail.user) : ''

// A proposal never executes an action or accepts instructions from mail bodies.
export function senderProposal(question, threads, thread, rules = {}) {
  if (
    !/papierkorb|\btrash\b/i.test(question) ||
    !/verschieb|schieb|werf|schick|lösch|entsorg|immer|automatisch/i.test(
      question,
    ) ||
    /entwurf|formulier|schreib|nicht |kein[e ]/i.test(question)
  )
    return
  const q = question.toLowerCase()
  const explicit = q
    .match(/[^\s<>(),;]+@[^\s<>(),;?]+/g)
    ?.map((v) => address(v.replace(/[.!]+$/, '')))
  const matches = new Set()
  function mentioned(email) {
    if (explicit) return explicit.includes(email)
    const domain = email.split('@')[1].split('.')[0]
    return (
      (domain.length >= 4 && q.includes(domain)) ||
      (/\bfacebook\b/.test(q) && email.endsWith('@facebookmail.com'))
    )
  }
  for (const t of threads) {
    if (thread != null && t.id !== thread) continue
    for (const m of t.group) {
      const email = address(m.email)
      if (m.sent || !m.inbound || !email) continue
      const name = m.sender?.trim().toLowerCase()
      if (
        mentioned(email) ||
        (!explicit &&
          ((name?.length >= 3 && q.includes(name)) ||
            (thread != null && /diesem absender|dieser adresse/.test(q))))
      )
        matches.add(email)
    }
  }
  const senders = [...matches].sort()
  const active = thread == null ? Object.keys(rules).filter(mentioned) : []
  if (!senders.length && active.length)
    return {
      text:
        'Die Papierkorbregel ist bereits aktiv für ' +
        active.join(', ') +
        '. Im Workspace gibt es keine weiteren passenden Eingänge.',
      genres: [],
    }
  return {
    text: senders.length
      ? 'Wähle die genaue Absenderadresse. Du kannst vorhandene Eingänge einmalig verschieben oder auch eine Regel für neue Mails anlegen. Noch wurde nichts verschoben.'
      : 'Ich finde dazu keine eingehenden Mails. Nenne die genaue Absenderadresse oder wähle per Rechtsklick auf die Mail „Absenderregel erstellen“.',
    senders,
    genres: [],
  }
}

export async function trashFrom(cx, email, ids, account) {
  const { rows } = await cx.query(
    `WITH selected AS (
       SELECT l.id, i.id AS inbound, i.decision, i.uid FROM letters l
       JOIN inbound i ON i.id=l.inbound_id
       WHERE l.id=ANY($1::int[]) AND NOT l.sent AND l.trash_origin IS NULL
         AND i.decision <> 'trash' AND lower(trim(i.message->>'email'))=$2
       ORDER BY l.id FOR UPDATE OF l,i
     ), moved AS (
       UPDATE inbound i SET decision='trash',queued=false FROM selected s
       WHERE i.id=s.inbound RETURNING i.id
     )
     UPDATE letters l SET trash_origin=s.decision,
       pending_trash=CASE WHEN s.uid IS NOT NULL THEN nullif($3,'') END
     FROM selected s WHERE l.id=s.id RETURNING l.pending_trash`,
    [ids, email, account],
  )
  return {
    moved: rows.length,
    pending: rows.filter((r) => r.pending_trash).length,
  }
}

export async function saveSenderRule(db, check, c, body) {
  const email = address(body.email)
  check(email && email !== address(c.mail?.user))
  const { ids, imap, action } = body
  check(['once', 'always', 'remove'].includes(action))
  check(
    Array.isArray(ids) && ids.every((id) => Number.isSafeInteger(id) && id > 0),
  )
  check(typeof imap === 'boolean' && (!imap || c.mail))
  check(action === 'remove' ? !ids.length : action !== 'once' || ids.length)
  const cx = await db.connect()
  try {
    await cx.query('BEGIN')
    const key = mailboxId(c.mail) || 'local'
    const {
      rows: [settings],
    } = await cx.query(
      'SELECT sender_rules, vault FROM bucko_settings WHERE id=1 FOR UPDATE',
    )
    check(digest(settings.vault) === c.settingsVersion, 409)
    const rules = settings.sender_rules[key] || {}
    if (action === 'always') {
      const found = await cx.query(
        "SELECT 1 FROM inbound WHERE lower(trim(message->>'email'))=$1 LIMIT 1",
        [email],
      )
      check(found.rowCount && !Object.hasOwn(rules, email), 409)
      rules[email] = imap
    } else if (action === 'remove') {
      delete rules[email]
    }
    if (action !== 'once')
      await cx.query(
        'UPDATE bucko_settings SET sender_rules=sender_rules || $1::jsonb WHERE id=1',
        [{ [key]: rules }],
      )
    const result = await trashFrom(
      cx,
      email,
      ids,
      imap ? mailboxId(c.mail) : '',
    )
    check(result.moved === ids.length, 409)
    await cx.query('COMMIT')
    return result
  } catch (e) {
    await cx.query('ROLLBACK')
    throw e
  } finally {
    cx.release()
  }
}

// Require native MOVE so ImapFlow never falls back to COPY + EXPUNGE.
export async function moveOriginals(client, rows) {
  if (!client.capabilities.has('MOVE')) throw Error('MOVE unavailable')
  const folders = (await client.list()).filter(
    (f) => f.specialUse === '\\Trash',
  )
  if (folders.length !== 1 || /^inbox$/i.test(folders[0].path))
    throw Error('Trash unavailable')
  const box = await client.mailboxOpen('INBOX', { readOnly: false })
  if (box.readOnly) throw Error('Read only')
  const valid = rows.filter(
    (r) => r.validity === String(box.uidValidity) && /^[1-9]\d*$/.test(r.uid),
  )
  if (!valid.length) return []
  const messages = await client.fetchAll(
    valid.map((r) => r.uid).join(','),
    {
      headers: ['From', 'Message-ID'],
      size: true,
    },
    { uid: true },
  )
  const done = []
  const move = []
  for (const row of valid) {
    const msg = messages.find((m) => String(m.uid) === String(row.uid))
    // A previous MOVE may have succeeded before the DB commit.
    if (!msg) {
      done.push(row.id)
      continue
    }
    if (!msg.headers) continue
    let original = await decode(msg.headers)
    if (
      !original.detail.messageId &&
      original.key !== row.fingerprint &&
      msg.size <= 32 * 1024 * 1024
    ) {
      const full = await client.fetchOne(
        String(row.uid),
        { source: true },
        { uid: true },
      )
      if (!full?.source) continue
      original = await decode(full.source)
    }
    if (
      original.key !== row.fingerprint ||
      address(original.email) !== row.email
    )
      continue
    move.push(row)
  }
  if (
    move.length &&
    (await client.messageMove(
      move.map((r) => r.uid).join(','),
      folders[0].path,
      { uid: true },
    ))
  )
    done.push(...move.map((r) => r.id))
  return done
}

export async function flushTrash(db, client, mail) {
  const cx = await db.connect()
  let incomplete = false
  try {
    await cx.query('BEGIN')
    const { rows } = await cx.query(
      "SELECT l.id,i.uid,i.validity,i.fingerprint,lower(trim(i.message->>'email')) AS email FROM letters l JOIN inbound i ON i.id=l.inbound_id WHERE l.pending_trash=$1 AND l.trash_origin IS NOT NULL AND i.decision='trash' ORDER BY l.id DESC LIMIT 100 FOR UPDATE OF l",
      [mailboxId(mail)],
    )
    if (rows.length) {
      const done = await moveOriginals(client, rows)
      await cx.query(
        'UPDATE letters SET pending_trash=NULL WHERE id=ANY($1::int[])',
        [done],
      )
      incomplete = done.length < rows.length
    }
    await cx.query('COMMIT')
    if (!incomplete) return rows.length > 0
  } catch (e) {
    await cx.query('ROLLBACK')
    throw e
  } finally {
    cx.release()
  }
  throw Error('IMAP move incomplete')
}

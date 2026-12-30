import { address } from './contacts.mjs'
import { decode, digest } from './organize.mjs'
import { randomUUID } from 'node:crypto'
import { matchesFilter, validFilter } from './mail-filter.ts'

// Original installations stored exact sender -> IMAP booleans. Keep them
// intact until the first edit and assign a stable identifier on read.
export function readFilters(raw = {}) {
  if (Array.isArray(raw)) return raw
  return Object.entries(raw).map(([email, imap]) => ({
    id: digest(email),
    mode: 'all',
    folder: 4,
    imap,
    conditions: [{ field: 'email', op: 'equals', value: email }],
  }))
}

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
  const active =
    thread == null
      ? readFilters(rules)
          .filter(
            (r) =>
              r.folder === 4 &&
              r.conditions.length === 1 &&
              r.conditions[0].field === 'email' &&
              r.conditions[0].op === 'equals',
          )
          .map((r) => address(r.conditions[0].value))
          .filter(mentioned)
      : []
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
      ? 'Wähle eine Adresse als Ausgangspunkt. Du kannst die Bedingungen und das Ziel vor dem Verschieben ändern.'
      : 'Ich finde dazu keine eingehenden Mails. Nenne die genaue Absenderadresse oder wähle per Rechtsklick auf die Mail „Absenderregel erstellen“.',
    senders,
    genres: [],
  }
}

export async function trashFrom(cx, ids, account) {
  const { rows } = await cx.query(
    `WITH selected AS (
       SELECT l.id, i.id AS inbound, i.decision, i.uid FROM letters l
       JOIN inbound i ON i.id=l.inbound_id
       WHERE l.id=ANY($1::int[]) AND NOT l.sent AND l.trash_origin IS NULL
         AND i.decision <> 'trash'
       ORDER BY l.id FOR UPDATE OF l,i
     ), moved AS (
       UPDATE inbound i SET decision='trash',queued=false FROM selected s
       WHERE i.id=s.inbound RETURNING i.id
     )
     UPDATE letters l SET trash_origin=s.decision,
       pending_trash=CASE WHEN s.uid IS NOT NULL THEN nullif($2,'') END
     FROM selected s WHERE l.id=s.id RETURNING l.pending_trash`,
    [ids, account],
  )
  return {
    moved: rows.length,
    pending: rows.filter((r) => r.pending_trash).length,
  }
}

export async function saveSenderRule(db, check, c, body, letters) {
  const { action, ids } = body
  check(['once', 'always', 'remove', 'edit'].includes(action))
  check(
    Array.isArray(ids) &&
      ids.every(
        (id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647,
      ) &&
      new Set(ids).size === ids.length,
  )
  check(action === 'remove' ? !ids.length : action !== 'once' || ids.length)
  // Older, already-open clients can still submit a single exact sender.
  const legacy = !body.rule && address(body.email)
  const rule = legacy ? readFilters({ [legacy]: body.imap })[0] : body.rule
  const editing = action === 'edit' || action === 'remove'
  if (action !== 'remove') {
    check(validFilter(rule) && (!rule.imap || c.mail))
    check(
      !rule.conditions.some(
        (x) =>
          x.field === 'email' &&
          x.op === 'equals' &&
          address(x.value) === address(c.mail?.user),
      ),
    )
  }
  const key = mailboxId(c.mail) || 'local'
  const owners = new Set()
  if (ids.length) {
    const expected = new Set(ids)
    const { threads } = await letters.catalogue()
    for (const t of threads) {
      if (body.thread != null && t.id !== body.thread) continue
      for (const m of t.group) {
        if (!expected.has(m.id)) continue
        check(m.inbound && t.owner && matchesFilter(rule, m, c.mail?.user), 409)
        owners.add(t.owner)
        expected.delete(m.id)
      }
    }
    check(!expected.size, 409)
  }
  const cx = await db.connect()
  try {
    await cx.query('BEGIN')
    if (action !== 'remove' && rule.folder >= 6) {
      await cx.query('LOCK TABLE mail_folders IN SHARE MODE')
      check(
        (
          await cx.query('SELECT 1 FROM mail_folders WHERE id=$1', [
            rule.folder,
          ])
        ).rowCount,
        409,
      )
    }
    const {
      rows: [settings],
    } = await cx.query(
      'SELECT sender_rules,vault FROM bucko_settings WHERE id=1 FOR UPDATE',
    )
    check(digest(settings.vault) === c.settingsVersion, 409)
    const rules = readFilters(settings.sender_rules[key])
    if (action !== 'once') {
      const index = rules.findIndex(
        (r) => r.id === (legacy ? rule.id : body.id),
      )
      if (editing) {
        check(index >= 0, 409)
        if (!legacy)
          check(
            JSON.stringify(rules[index]) === JSON.stringify(body.previous),
            409,
          )
      }
      if (action === 'remove') rules.splice(index, 1)
      else {
        const { folder, imap, mode } = rule
        const conditions = rule.conditions.map(({ field, op, value }) => ({
          field,
          op,
          value: value.trim(),
        }))
        const next = {
          id: editing ? rules[index].id : legacy ? rule.id : randomUUID(),
          folder,
          imap,
          mode,
          conditions,
        }
        const signature = (r) =>
          JSON.stringify([
            r.mode,
            r.conditions
              .map((x) => [x.field, x.op, x.value.toLowerCase()])
              .sort(),
          ])
        check(
          !rules.some(
            (r, i) => i !== index && signature(r) === signature(next),
          ),
          409,
        )
        if (editing) rules[index] = next
        else rules.unshift(next)
      }
      await cx.query(
        'UPDATE bucko_settings SET sender_rules=sender_rules || $1::jsonb WHERE id=1',
        [{ [key]: rules }],
      )
    }
    let result = { moved: 0, pending: 0 }
    if (ids.length) {
      if (rule.folder === 4) {
        result = await trashFrom(cx, ids, rule.imap ? mailboxId(c.mail) : '')
        check(result.moved === ids.length, 409)
      } else {
        const changed = await cx.query(
          'UPDATE letters SET manual_folder=$1 WHERE id=ANY($2::int[]) AND trash_origin IS NULL',
          [rule.folder, [...owners]],
        )
        check(changed.rowCount === owners.size, 409)
        result.moved = changed.rowCount
      }
    }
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

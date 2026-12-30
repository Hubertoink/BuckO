import {
  groupLetters,
  connectGroups,
  repliesByIncoming,
  signature,
  judge,
  calendarHint,
  replyAcceptance,
  quotedProfile,
  assignSides,
} from './conversations.mjs'
import {
  choosePhoto,
  imageInfo,
  artistLinkFilter,
  originalApplication,
  splitHistory,
} from './media.mjs'
import {workspaceTools} from './booking-ai.mjs'
import { relevance } from './mailbox.mjs'
import { recoverLayout } from './mail-layout.mjs'
import { socialIcons } from './draft-images.mjs'
import {
  local,
  decode,
  activePrompts,
  ruleId,
  mailboxClient,
} from './organize.mjs'

// Expose one short excerpt with the existing list response. Never pick up
// an older quoted reply when a message only contains an attachment.
export function mailPreview(runs, files = []) {
  const { authored } = splitHistory(runs || [])
  const text = authored.split(/\n-- ?\r?\n/)[0].trim()
  const message =
    text
      .replace(
        /^(?:hallo|hey|hi|hoi|liebe[rns]?|guten (?:tag|morgen|abend)|dear|hello|moin|servus)\b[^,\n.!?]{0,40}[,!]?[ \t]*\r?\n+/iu,
        '',
      )
      .trim() || text
  return message
    ? message.replace(/\s+/g, ' ').slice(0, 200).toWellFormed()
    : files.length
      ? files
          .map((f) => f.name)
          .join(' · ')
          .slice(0, 200)
      : ''
}

// Mail copies keep their own part numbers. Compute the same SHA-256 as the
// material archive, in one query for previously unseen incoming images.
export async function identifyMailImages(messages, query, hashes) {
  const pending = new Map()
  for (const m of messages) {
    if (m.sent || m.trashed) continue
    for (const file of m.files) {
      if (!file.image) continue
      const key = m.id + ':' + file.part
      if (hashes.has(key)) file.hash = hashes.get(key)
      else pending.set(key, { letter: m.id, file })
    }
  }
  if (!pending.size) return
  const parts = [...pending.values()]
  const { rows } = await query(
    `select f.letter, f.part, encode(sha256(f.bytes), 'hex') as hash
     from unnest($1::int[], $2::int[]) as candidates(letter, part)
     join mail_files f using (letter, part)`,
    [parts.map((p) => p.letter), parts.map((p) => p.file.part)],
  )
  for (const { letter, part, hash } of rows) {
    const key = letter + ':' + part
    pending.get(key).file.hash = hash
    hashes.set(key, hash)
  }
}

// Existing letters also have the original bytes and the resolved CID references.
// Only change the catalogue, never the stored part numbers used by HTML and downloads.
async function omitSocialIcons(messages, query) {
  const icons = [...socialIcons.values()]
  const sizes = new Set(icons.map((icon) => icon.length))
  const letters = []
  const parts = []
  for (const m of messages)
    for (const f of m.files) {
      if (f.explicitAttachment || f.image !== 'image/png' || !sizes.has(f.size))
        continue
      letters.push(m.id)
      parts.push(f.part)
    }
  if (!parts.length) return

  // Size only narrows the lookup. Require both the exact asset and its use as a link icon.
  const { rows } = await query(
    `select f.letter, f.part from unnest($1::int[], $2::int[]) as candidates(letter, part)
     join mail_files f using (letter, part)
     join letters l on l.id=f.letter
     where f.bytes = any($3::bytea[])
       and jsonb_path_exists(l.layout,
         '$.root.** ? (@.tag == "a" && exists(@.href)).children[*] ? (
            @.tag == "img" && @.part == $part && @.width == "15" && @.height == "15")',
         jsonb_build_object('part', f.part))`,
    [letters, parts, icons],
  )
  const hidden = new Set(rows.map((r) => r.letter + ':' + r.part))
  for (const m of messages)
    if (m.files.length)
      m.files = m.files.filter((f) => !hidden.has(m.id + ':' + f.part))
}

function visibleHint(group, verdict, dismissals) {
  const hint = calendarHint(group, verdict)
  return hint && !dismissals.some((d) => d.date === hint.date)
    ? hint
    : undefined
}

const filename = (s) =>
  encodeURIComponent(s.toWellFormed()).replace(
    /['()*]/g,
    (x) => '%' + x.charCodeAt(0).toString(16),
  )
const types = [
  'booking',
  'reply',
  'confirmation',
  'cancellation',
  'spam',
  'other',
  'done',
]
const destinations = [0, 3, 5]
const builtins = [
  'Posteingang',
  'Entwürfe',
  'Gesendet',
  'Archiv',
  'Papierkorb',
  'Erledigt',
]
export function library({ db, config, changed, runInteractive, check, artistChecks }) {
  const query = (text, values) => db.query(text, values)
  const imageHashes = new Map()
  let edition = Date.now(),
    cache,
    running = false
  function invalidate() {
    edition++
    cache = undefined
    changed()
  }
  async function save(m, inbound = null, transaction) {
    if (!m.detail) return
    const { files, runs, layout = false, ...headers } = m.detail
    const descriptors = files.map(({ bytes, ...f }) => f)
    const stamp = Number.isFinite(Date.parse(m.received))
      ? new Date(m.received)
      : new Date()
    const data = {
      ...headers,
      format: 2,
      subject: m.subject,
      sender: m.sender,
      email: m.email,
      to: m.to,
      runs,
      files: descriptors,
      photo: choosePhoto(descriptors),
      dates: local(m).dates,
    }
    const cx = transaction || await db.connect()
    try {
      if (!transaction) await cx.query('BEGIN')
      const {
        rows: [row],
      } = await cx.query(
        "insert into letters(fingerprint,inbound_id,sent,stamp,data,layout) values($1,$2,$3,$4,$5,$6) on conflict(fingerprint) do update set data=excluded.data,layout=excluded.layout where letters.data->>'format' is null and letters.inbound_id=excluded.inbound_id returning id",
        [
          (inbound ? 'in:' : 'sent:') + m.key,
          inbound,
          !inbound,
          stamp,
          data,
          layout,
        ],
      )
      if (row)
        for (const f of files)
          await cx.query(
            'insert into mail_files(letter,part,bytes) values($1,$2,$3) on conflict(letter,part) do update set bytes=excluded.bytes',
            [row.id, f.part, f.bytes],
          )
      if (transaction) return row?.id
      await cx.query('COMMIT')
      if (row) {
        for (const f of files) imageHashes.delete(row.id + ':' + f.part)
        invalidate()
      }
    } catch (e) {
      if (!transaction) await cx.query('ROLLBACK')
      throw e
    } finally {
      if (!transaction) cx.release()
    }
  }
  const recovering = new Map()
  async function layoutFor(id) {
    const {
      rows: [row],
    } = await query(
      'select l.layout, i.validity,i.uid,i.fingerprint from letters l left join inbound i on i.id=l.inbound_id where l.id=$1',
      [id],
    )
    check(row, 404)
    if (row.layout !== null) return row.layout
    if (!row.uid || !row.validity) return false
    if (recovering.has(id)) return recovering.get(id)
    if (recovering.size >= 2) return false
    const task = (async () => {
      try {
        const { mail } = await config()
        if (!mail) return false
        const layout = await recoverLayout(
          await mailboxClient(mail),
          row,
          decode,
        )
        if (layout !== null)
          await query(
            'update letters set layout=$1 where id=$2 and layout is null',
            [layout, id],
          )
        return layout || false
      } catch {
        return false
      } finally {
        recovering.delete(id)
      }
    })()
    recovering.set(id, task)
    return task
  }
  async function repair(client) {
    // A previous installation has no link/attachment metadata. Match by
    // UIDVALIDITY, UID and fingerprint, without re-running inbound actions.
    const validity = String(client.mailbox.uidValidity)
    const { rows } = await query(
      "select i.id,i.uid,i.fingerprint from inbound i left join letters l on l.inbound_id=i.id where i.validity=$1 and (l.id is null or (l.data->>'format' is null and jsonb_array_length(l.data->'files')>0)) and i.uid is not null order by i.id",
      [validity],
    )
    if (!rows.length) return
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100)
      const sizes = await client.fetchAll(
        chunk.map((x) => x.uid).join(','),
        { size: true },
        { uid: true },
      )
      const available = new Map(sizes.map((m) => [String(m.uid), m.size]))
      for (const r of chunk) {
        if (
          !available.has(String(r.uid)) ||
          available.get(String(r.uid)) > 32 * 1024 * 1024
        )
          continue
        const msg = await client.fetchOne(
          String(r.uid),
          { source: true },
          { uid: true },
        )
        if (!msg?.source) continue
        try {
          const m = await decode(msg.source)
          if (m.key === r.fingerprint) await save(m, r.id)
        } catch {
          console.error('Could not restore a mail attachment')
        }
      }
    }
  }
  // Older sent mail only kept one combined recipient list. Recover the
  // split from matching IMAP headers without re-importing bodies or files.
  async function repairRecipients(client, previous, state) {
    const before =
      previous?.validity === state.validity
        ? previous.recipientBefore
        : undefined
    if (before === 0 || !client.mailbox.exists) return 0
    const { rowCount } = await query(
      "select 1 from letters where sent and not (data ? 'toList') and jsonb_array_length(data->'recipients') > 1 limit 1",
    )
    if (!rowCount) return 0
    const ids = await client.search({ all: true }, { uid: true })
    if (!Array.isArray(ids)) throw Error('UID')
    const candidates = ids
      .filter((uid) => !before || uid < before)
      .sort((a, b) => b - a)
    const batch = candidates.slice(0, 200)
    if (!batch.length) return 0
    const headers = await client.fetchAll(
      batch.join(','),
      { headers: ['From', 'Message-ID', 'To', 'Cc'] },
      { uid: true },
    )
    const updates = []
    for (const row of headers) {
      if (!row.headers) continue
      let mail
      try {
        mail = await decode(row.headers)
      } catch {
        continue
      }
      const { toList, ccList, ccNames, recipients, messageId } = mail.detail
      if (!messageId || recipients.length < 2) continue
      for (const prefix of ['sent:', 'in:'])
        updates.push({
          fingerprint: prefix + mail.key,
          recipients,
          fields: { toList, ccList, ccNames },
        })
    }
    if (updates.length) {
      const result = await query(
        `UPDATE letters AS l SET data=l.data || h.fields
        FROM jsonb_to_recordset($1::jsonb) AS h(fingerprint text, recipients jsonb, fields jsonb)
        WHERE l.fingerprint=h.fingerprint AND NOT (l.data ? 'toList')
        AND l.data->'recipients'=h.recipients`,
        [JSON.stringify(updates)],
      )
      if (result.rowCount) invalidate()
    }
    return candidates.length > batch.length ? batch.at(-1) : 0
  }
  async function catalogue() {
    if (cache) return cache
    const start = edition
    const { rows } = await query(
      "select l.id,l.inbound_id,l.sent,l.stamp,l.data,l.trash_origin,l.manual_tag,l.manual_folder,i.unread, case when l.layout#>>'{root,children,0,tag}'='blockquote' then l.layout#>'{root,children}' end as wrapper, json_build_object('band',i.analysis->>'band','city',i.analysis->>'city','genres',i.analysis->'genres','type',i.analysis->>'type','hits',i.analysis->'ruleHits','dates',case when i.analysis->>'source'='KI' then i.analysis->'dates' end) as analysis from letters l left join inbound i on i.id=l.inbound_id",
    )
    const { model, mail, rules, promptRules, fullHistory,memory } = await config()
    const active = new Set(activePrompts(promptRules).map(ruleId))
    const messages = rows.map(
      ({
        id,
        inbound_id,
        sent,
        stamp,
        data,
        analysis,
        trash_origin,
        manual_tag,
        manual_folder,
        wrapper,
        unread,
      }) => ({
        ruleHits: (analysis.hits || []).filter((hit) => active.has(hit.id)),
        manualTag: manual_tag,
        manualFolder: manual_folder,
        unread,
        trashed: !!trash_origin,
        id,
        analysis,
        inbound: inbound_id,
        sent,
        stamp: stamp.toISOString(),
        ...data,
        runs: originalApplication({...data, sent}, wrapper),
      }),
    )
    const visible = assignSides(messages, mail?.user)
    await omitSocialIcons(visible, query)
    await identifyMailImages(visible, query, imageHashes)
    const filterLinks = artistLinkFilter(visible, mail?.user)
    for (const m of visible) {
      // Keep candidate positions for the model. The immediate, unreviewed
      // link list must not attribute another act's referral to the sender.
      m.artistCandidates=m.sent?[]:filterLinks(m.runs,m.email,m.analysis?.band,true)
      m.links=m.sent?[]:filterLinks(m.runs,m.email,m.analysis?.band)
    }
    const groups = groupLetters(visible.filter((m) => !m.trashed))
    const trash = visible
      .filter((m) => m.trashed)
      .map((m) => ({ id: m.id, group: [m], trashed: true }))
    const { rows: results } = await query(
      'select signature,result from conversation_results',
    )
    const { rows: decisions } = await query(
      'select source, proposed_date as date, reason from dismissed_proposals order by proposed_date desc',
    )
    const bySource = new Map()
    for (const entry of decisions) {
      if (!bySource.has(entry.source)) bySource.set(entry.source, [])
      bySource.get(entry.source).push(entry)
    }
    const verdicts = new Map(results.map((x) => [x.signature, x.result]))
    const { rows: covers } = await query('select band,updated from covers')
    const eligible = (group) =>
      fullHistory
        ? group
        : group.filter((m) => relevance({ received: m.stamp }, m).analyze)
    const { rows: links } = await query(
      'select source,target from thread_links order by source,target',
    )
    const threads = connectGroups(groups, links).map(
      ({ group, connections, latest }) => {
        const recent = eligible(group)
        const signatureFor=g=>signature(g,model,[memory,activePrompts(promptRules),g.flatMap(m=>bySource.get(m.id)||[])])
        const sig = signatureFor(recent)
        const direct =
          verdicts.get(sig) || replyAcceptance(group)
        // While a combined history awaits analysis, keep the assessment of
        // the most recent chain. Never carry it forward to a new reply.
        const result =
          direct ||
          (connections.length
            ? verdicts.get(signatureFor(eligible(latest)))
            : undefined)
        const verdict =
          result?.status === 'both' && !result.profile
            ? { ...result, profile: quotedProfile(group) }
            : result
        // A new incoming message should reopen a completed conversation.
        const owner =
          group.filter((m) => m.inbound && !m.sent).at(-1) ||
          group.filter((m) => m.inbound).at(-1)
        const tag =
          owner?.manualTag ||
          {
            venue: 'confirmation',
            external: 'confirmation',
            both: 'confirmation',
            cancelled: 'cancellation',
          }[verdict?.status] ||
          owner?.analysis?.type ||
          'other'
        const folder = owner?.manualFolder ?? rules[tag] ?? 0
        return {
          id: Math.min(...group.map((x) => x.id)),
          group,
          connections,
          judged: verdicts.has(sig),
          answers: repliesByIncoming(group),
          dismissals: group.flatMap((m) => bySource.get(m.id) ?? []),
          recent,
          sig,
          verdict,
          tag,
          folder,
          owner: owner?.id,
          manual: !!owner?.manualTag,
        }
      },
    )
    const result = {
      threads,
      trash,
      rules,
      covers: Object.fromEntries(covers.map((c) => [c.band, +c.updated])),
    }
    if (start === edition) cache = result
    return result
  }
  async function processThreads() {
    if (running) return
    running = true
    try {
      const c = await config()
      if (!c.key || !c.autoAI) return
      const { threads } = await catalogue()
      for (const { recent, sig, judged, dismissals } of threads) {
        if (
          judged ||
          !recent.some((m) => m.sent) ||
          !recent.some((m) => !m.sent)
        )
          continue
        const now = await config()
        if (
          !now.autoAI ||
          !now.key ||
          now.model !== c.model ||
          !!now.fullHistory !== !!c.fullHistory
        )
          return
        let result
        try {
          const {rows:[workspace]}=await query("select state->'artists' as artists,state->'events' as events from bucko_workspace where id=1")
          result = await runInteractive(() =>
            judge(
              now.key,
              now.model,
              recent,
              fetch,
              now.memory,
              activePrompts(now.promptRules),
              dismissals.filter((d) => d.reason).slice(-8),
              workspaceTools(workspace.artists,workspace.events,[{group:recent}],new Set(recent.map(m=>m.id))),
              async()=>{const latest=await config();return latest.autoAI && latest.key===now.key && !!latest.fullHistory===!!now.fullHistory},
            ),
          )
        } catch {
          console.error('Conversation analysis unavailable')
          continue
        }
        await query(
          'insert into conversation_results(signature,result) values($1,$2) on conflict do nothing',
          [sig, result],
        )
        invalidate()
      }
    } catch {
      console.error('Conversation queue unavailable')
    } finally {
      running = false
    }
  }
  async function routing(hits) {
    const { threads } = await catalogue()
    const result = new Map()
    for (const t of threads) {
      if (hits && !hits.has(t.id)) continue
      for (const m of t.group)
        if (m.inbound)
          result.set(m.inbound, {
            folder: t.folder,
            thread: t.id,
            tag: t.tag,
            unread: m.unread,
          })
    }
    return result
  }
  async function folders(cx = db) {
    return (
      await cx.query(
        'select id,name,parent from mail_folders order by lower(name),id',
      )
    ).rows
  }
  async function editFolder(body) {
    const cx = await db.connect()
    try {
      await cx.query('begin')
      await cx.query('lock table mail_folders in share row exclusive mode')
      const all = await folders(cx)
      const byId = new Map(all.map((f) => [f.id, f]))
      const { id, parent } = body
      let saved
      if (id !== undefined) check(byId.has(id), 404)
      if (body.remove === true) {
        check(byId.has(id) && !all.some((f) => f.parent === id), 409)
        const used = await cx.query(
          `select 1 from letters where manual_folder=$1 union all select 1 from bucko_settings
           where exists(select from jsonb_each_text(mail_rules) r where r.value=$2)
              or jsonb_path_exists(sender_rules, '$.*[*].folder ? (@ == $target)',jsonb_build_object('target',$2::text::int))`,
          [id, String(id)],
        )
        check(!used.rowCount, 409)
        await cx.query('delete from mail_folders where id=$1', [id])
      } else {
        const name =
          typeof body.name === 'string'
            ? body.name.trim().replace(/\s+/g, ' ')
            : ''
        check(name && name.length <= 60 && !/[\x00-\x1f\/\\]/.test(name))
        check(
          !builtins.some((x) => x.toLowerCase() === name.toLowerCase()),
          409,
        )
        let ancestor = parent
        const seen = new Set()
        while (byId.has(ancestor)) {
          check(ancestor !== id && !seen.has(ancestor))
          seen.add(ancestor)
          ancestor = byId.get(ancestor).parent
        }
        check(ancestor === -1 || destinations.includes(ancestor))
        saved = (
          id === undefined
            ? await cx.query(
                'insert into mail_folders(name,parent) values($1,$2) returning *',
                [name, parent],
              )
            : await cx.query(
                'update mail_folders set name=$2,parent=$3 where id=$1 returning *',
                [id, name, parent],
              )
        ).rows[0]
      }
      await cx.query('commit')
      invalidate()
      return saved
    } catch (e) {
      await cx.query('rollback')
      if (e.code === '23505') check(false, 409)
      throw e
    } finally {
      cx.release()
    }
  }
  // Validate and write under a shared lock so a concurrent delete cannot
  // leave a conversation or a rule pointing to a missing folder.
  async function writeTargets(ids, sql, params) {
    const cx = await db.connect()
    try {
      await cx.query('begin')
      await cx.query('lock table mail_folders in share mode')
      const valid = new Set([
        ...destinations,
        ...(await folders(cx)).map((f) => f.id),
      ])
      check(ids.every((id) => valid.has(id)))
      await cx.query(sql, params)
      await cx.query('commit')
    } catch (e) {
      await cx.query('rollback')
      throw e
    } finally {
      cx.release()
    }
  }
  async function route(path, get, body, res, reply) {
    if (!get && path === '/api/letters/connect') {
      const { source, target, disconnect } = body
      check(
        Number.isSafeInteger(source) &&
          Number.isSafeInteger(target) &&
          source < target &&
          typeof disconnect === 'boolean',
      )
      const { threads } = await catalogue()
      if (disconnect) {
        check(
          threads.some((t) =>
            t.connections.some(
              (e) => e.source === source && e.target === target,
            ),
          ),
          409,
        )
        await query('delete from thread_links where source=$1 and target=$2', [
          source,
          target,
        ])
      } else {
        const current = (id) =>
          threads.find((t) => t.id === id)?.group.map((m) => m.id)
        check(
          Array.isArray(body.left) &&
            Array.isArray(body.right) &&
            JSON.stringify(current(source)) === JSON.stringify(body.left) &&
            JSON.stringify(current(target)) === JSON.stringify(body.right),
          409,
        )
        const { rowCount } = await query(
          'insert into thread_links(source,target) select $1::int,$2::int where (select count(*) from letters where id in ($1,$2) and trash_origin is null)=2 on conflict do nothing',
          [source, target],
        )
        check(rowCount === 1, 409)
      }
      invalidate()
      void processThreads()
      return reply(200, { ok: true })
    }
    if (!get && path === '/api/letters/proposal') {
      const { id, source, date, restore, reason = '' } = body
      check(
        Number.isSafeInteger(source) &&
          typeof date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(date) &&
          typeof restore === 'boolean' &&
          typeof reason === 'string' &&
          reason.length <= 500,
      )
      const { threads } = await catalogue()
      const thread = threads.find((t) => t.id === id)
      check(thread && thread.group.some((m) => m.id === source), 409)
      if (restore) {
        await query(
          'delete from dismissed_proposals where source=$1 and proposed_date=$2',
          [source, date],
        )
      } else {
        const hint = calendarHint(thread.group, thread.verdict)
        check(hint && hint.source === source && hint.date === date, 409)
        await query(
          'insert into dismissed_proposals(source,proposed_date,reason) values($1,$2,$3) on conflict do nothing',
          [source, date, reason.trim()],
        )
      }
      invalidate()
      return reply(200, { ok: true })
    }
    if (!get && path === '/api/letters/folders') {
      const folder = await editFolder(body)
      return reply(200, { folder })
    }
    if (!get && path === '/api/letters/rules') {
      const { rules } = body
      check(
        rules &&
          typeof rules === 'object' &&
          !Array.isArray(rules) &&
          Object.entries(rules).every(([k]) => types.includes(k)),
      )
      await writeTargets(
        Object.values(rules),
        'update bucko_settings set mail_rules=$1 where id=1',
        [rules],
      )
      invalidate()
      return reply(200, { ok: true })
    }
    if (!get && path === '/api/letters/organize') {
      const { threads } = await catalogue()
      const thread = threads.find((t) => t.id === body.id)
      check(thread?.owner && thread.owner === body.owner, 409)
      if (body.folder !== undefined) {
        await writeTargets(
          [body.folder],
          'update letters set manual_folder=$1 where id=$2',
          [body.folder, thread.owner],
        )
      } else {
        check(body.tag === null || types.includes(body.tag))
        await query(
          'update letters set manual_tag=$1,manual_folder=null where id=$2',
          [body.tag, thread.owner],
        )
      }
      invalidate()
      return reply(200, { ok: true })
    }
    if (!get && path === '/api/letters/trash') {
      check(typeof body.restore === 'boolean' && Number.isSafeInteger(body.id))
      // Keep the original IMAP message, profile and booking. Move only this
      // local message, even when its conversation has additional replies.
      const cx = await db.connect()
      try {
        await cx.query('BEGIN')
        const {
          rows: [m],
        } = await cx.query(
          'select inbound_id,trash_origin from letters where id=$1 for update',
          [body.id],
        )
        check(m, 404)
        if (Boolean(m.trash_origin) !== body.restore) {
          await cx.query('ROLLBACK')
          return reply(200, { ok: true })
        }
        let prior = 'sent'
        if (m.inbound_id) {
          const {
            rows: [i],
          } = await cx.query(
            'select decision from inbound where id=$1 for update',
            [m.inbound_id],
          )
          prior = i.decision
          await cx.query(
            "update inbound set decision=$2,queued=case when $2='trash' then false else queued end where id=$1",
            [m.inbound_id, body.restore ? m.trash_origin : 'trash'],
          )
        }
        await cx.query('update letters set trash_origin=$2,pending_trash=NULL where id=$1', [
          body.id,
          body.restore ? null : prior,
        ])
        await cx.query('COMMIT')
        invalidate()
      } catch (e) {
        await cx.query('ROLLBACK')
        throw e
      } finally {
        cx.release()
      }
      return reply(200, { ok: true })
    }
    if (get && path === '/api/letters') {
      const { threads, trash, covers, rules } = await catalogue()
      const proposals=(await config()).assistance?.calendar!==false
      const { rows: previews } = await query(
        'select band,name,status,kind,source,updated from web_covers',
      )
      return reply(200, {
        covers,
        artistChecks: await artistChecks?.(),
        webCovers: Object.fromEntries(
          previews.map(({ band, updated, ...item }) => [
            band,
            { ...item, updated: +updated },
          ]),
        ),
        folders: await folders(),
        rules,
        threads: [...threads, ...trash].map(
          ({
            id,
            connections,
            verdict,
            group,
            trashed,
            tag,
            folder,
            owner,
            manual,
            answers,
            dismissals,
          }) => ({
            connections,
            dismissals,
            tag,
            folder,
            owner,
            manual,
            trashed,
            id,
            verdict,
            mailDates: group.find((m) => m.id === owner)?.analysis?.dates,
            hint:
              !proposals || trashed || ['done', 'cancellation', 'spam'].includes(tag)
                ? undefined
                : visibleHint(group, verdict, dismissals),
            messages: group.map(
              ({
                id,
                inbound,
                sent,
                stamp,
                sender,
                email,
                to,
                recipientName,
                toList,
                ccList,
                ccNames,
                recipients,
                subject,
                runs,
                files,
                photo,
                links,
                ruleHits,
                limited,
              }) => ({
                id,
                answeredBy: answers?.get(id),
                preview: mailPreview(runs, files),
                inbound,
                sent,
                stamp,
                sender,
                email,
                to,
                recipientName,
                toList,
                ccList,
                ccNames,
                otherRecipients:
                  sent && !toList
                    ? recipients?.filter((x) => x !== to?.toLowerCase())
                    : undefined,
                subject,
                files,
                photo,
                ruleHits,
                limited,
                links,
              }),
            ),
          }),
        ),
      })
    }
    const layout = path.match(/^\/api\/letters\/(\d+)\/layout$/)
    if (layout && get)
      return reply(200, { layout: await layoutFor(Number(layout[1])) })
    const detail = path.match(/^\/api\/letters\/(\d+)$/)
    if (detail && get) {
      const { threads, trash } = await catalogue()
      const thread = [...threads, ...trash].find(
        (t) => t.id === Number(detail[1]),
      )
      check(thread, 404)
      return reply(
        200,
        thread.group.map(({ id, runs }) => ({ id, runs })),
      )
    }
    const file = path.match(/^\/api\/files\/(\d+)\/(\d+)(\/preview)?$/)
    const cover = path.match(/^\/api\/covers\/(\d+)$/)
    function stream(bytes, mime, name) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; sandbox; frame-ancestors 'none'",
      )
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader('Content-Type', mime || 'application/octet-stream')
      res.setHeader(
        'Content-Disposition',
        mime ? 'inline' : "attachment; filename*=UTF-8''" + filename(name),
      )
      res.setHeader('Content-Length', bytes.length)
      res.end(bytes)
    }
    if (get && file) {
      const {
        rows: [r],
      } = await query(
        "select f.bytes,l.data->'files'->($2::int) as info from mail_files f join letters l on f.letter=l.id where f.letter=$1 and f.part=$2",
        [+file[1], +file[2]],
      )
      check(r && (!file[3] || r.info.image), 404)
      return stream(r.bytes, file[3] ? r.info.image : null, r.info.name)
    }
    const web = path.match(/^\/api\/covers\/(\d+)\/web$/)
    if (get && web) {
      const {
        rows: [r],
      } = await query(
        "select bytes from web_covers where band=$1 and status='ready'",
        [Number(web[1])],
      )
      check(r?.bytes, 404)
      return stream(r.bytes, imageInfo(r.bytes).image, 'Webcover')
    }
    if (cover) {
      const band = Number(cover[1])
      if (get) {
        const {
          rows: [r],
        } = await query('select bytes from covers where band=$1', [band])
        check(r, 404)
        return stream(r.bytes, imageInfo(r.bytes).image, 'Cover')
      }
      const {
        rows: [existing],
      } = await query(
        "select 1 from bucko_workspace where state->'artists'->($1::int) is not null",
        [band],
      )
      check(existing, 404)
      if (body.reset) await query('delete from covers where band=$1', [band])
      else {
        const bytes = Buffer.from(body.source || '', 'base64')
        check(bytes.length < 6 * 1024 * 1024 && imageInfo(bytes).image, 400)
        await query(
          'insert into covers(band,bytes) values($1,$2) on conflict(band) do update set bytes=$2,material_id=null,updated=now()',
          [band, bytes],
        )
      }
      invalidate()
      return reply(200, { ok: true })
    }
    reply(404, {})
  }
  return {
    save,
    repair,
    repairRecipients,
    route,
    routing,
    catalogue,
    processThreads,
    invalidate,
    get edition() {
      return edition
    },
  }
}

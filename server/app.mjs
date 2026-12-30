import {
  marketingService,
  marketingIntent,
  sources as marketingSources,
} from './marketing.mjs'
import { uploadImage, previewImage, pruneImages } from './draft-images.mjs'
import { outgoing, smtpHost } from './outgoing.mjs'
import { findMail, folderHits } from './mail-search.mjs'
import { workspaceChat, inspectBand } from './workspace-chat.mjs'
import { coverReview } from './cover-review.mjs'
import { coverQueue } from './web-covers.mjs'
import { bandBios } from './band-bios.mjs'
import { profileChecks } from './profile-checks.mjs'
import {workspaceTools,eligibleThreads} from './booking-ai.mjs'
import { artistResearch,researchWeb } from './research.mjs'
import { materials } from './materials.mjs'
import { artistFor,conversationInput } from './conversations.mjs'
import { library } from './library.mjs'
import { scanInbox, relevance, day } from './mailbox.mjs'
import { createServer } from 'node:http'
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import {
  analyze,
  chat,
  decode,
  digest,
  local,
  readInbox,
  defaultModel,
  models,
  probe,
} from './organize.mjs'
import { address, collectSent } from './contacts.mjs'
import { mailboxId, readFilters, saveSenderRule, trashFrom, flushTrash, senderProposal } from './sender-rules.mjs'
import { matchesFilter } from './mail-filter.ts'

const {
  BUCKO_ORIGIN: origin,
  BUCKO_USER: user,
  BUCKO_PASSWORD: password,
  BUCKO_MASTER: master,
} = process.env
if (
  !origin ||
  !user ||
  !(password?.length >= 20) ||
  !/^[a-f0-9]{64}$/i.test(master)
)
  throw Error('Missing configuration')
const secure = origin.startsWith('https://')
if (!secure && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  throw Error('Invalid origin')
const db = new pg.Pool({ max: 6, connectionTimeoutMillis: 5000 })
db.on('error', () => console.error('Database connection error'))
const query = (text, values) => db.query(text, values)
const html = readFileSync(
  new URL('../dist/index.html', import.meta.url),
  'utf8',
).replace('<head>', '<head><meta name="bucko-mode" content="live">')
const build = digest(html).slice(0, 12)
const account = digest(user + '\n' + password)
const cookie = secure ? '__Host-bucko' : 'bucko'
const vaultKey = Buffer.from(master, 'hex')
function seal(settings) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', vaultKey, iv)
  const data = Buffer.concat([
    cipher.update(JSON.stringify(settings), 'utf8'),
    cipher.final(),
  ])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}
function unseal(str) {
  const data = Buffer.from(str, 'base64'),
    cipher = createDecipheriv('aes-256-gcm', vaultKey, data.subarray(0, 12))
  cipher.setAuthTag(data.subarray(12, 28))
  return JSON.parse(
    Buffer.concat([
      cipher.update(data.subarray(28)),
      cipher.final(),
    ]).toString(),
  )
}
async function config() {
  const {
    rows: [row],
  } = await query('SELECT * FROM bucko_settings WHERE id=1')
  const settings = unseal(row.vault)
  return {
    model: defaultModel,
    assistance:{sites:true,search:true,pdf:false,calendar:true},
    ...settings,
    settingsVersion: digest(row.vault),
    rules: row.mail_rules,
    senderRules: readFilters(row.sender_rules[mailboxId(settings.mail) || 'local']),
    marketingScan: row.marketing_scan,
    sent: row.sent_state,
    outbox: row.outbox_state,
    cursor: row.cursor_state,
    checked: row.last_check,
    error: row.sync_error,
  }
}
async function searchArtists() {
  const { rows } =
    await query(`select b.name,b.email,b."originalEmail",b."receivedId",b."sourceThread",b."researchDecisions"
    from bucko_workspace w, jsonb_to_recordset(w.state->'artists') as b(name text,email text,"originalEmail" text,"receivedId" int,"sourceThread" int,"researchDecisions" jsonb,deleted boolean)
    where w.id=1 and b.deleted is not true`)
  return rows
}
const marketing = marketingService({
  query,
  config,
  changed: () => version++,
  runInteractive,
})
async function publicConfig(knownVersion) {
  const snapshot = version
  const includeIndex = knownVersion !== String(snapshot)
  const c = await config()
  const routes = await letters.routing()
  const {
    rows: [
      {
        count,
        unreadIds,
        mailIndex,
        pending,
        failed,
        classified,
        historyRemaining,
      },
    ],
  } = await query(
    `SELECT
       count(*) FILTER(WHERE decision='review')::int AS count,
       coalesce(array_agg(id) FILTER(WHERE decision='review' AND unread),'{}') AS "unreadIds",
       json_agg(json_build_array(id,historical,starred,analysis->>'type'))
         FILTER(WHERE $2::boolean AND decision='review') AS "mailIndex",
       count(*) FILTER(WHERE queued)::int AS pending,
       count(*) FILTER(WHERE analysis->>'failed'='true' AND NOT queued AND ($1 OR (decision='review' AND eligible)))::int AS failed,
       count(*) FILTER(WHERE decision='review' AND analysis->>'source'='KI' AND analysis->>'failed' IS NULL AND NOT queued)::int AS classified,
       count(*) FILTER(WHERE (NOT eligible OR decision<>'review') AND (analysis->>'source' IS DISTINCT FROM 'KI' OR analysis->>'failed'='true') AND NOT queued)::int AS "historyRemaining"
     FROM inbound WHERE decision IN ('review','archived','accepted')`,
    [!!c.fullHistory, includeIndex],
  )
  return {
    build,
    marketing: await marketing.links(),
    marketingScan: c.marketingScan,
    marketingSources: c.marketingSources,
    memory: c.memory || '',
    promptRules: c.promptRules || [],
    senderRules: c.senderRules,
    pendingTrash: (await query('select count(*)::int as n from letters where pending_trash=$1', [mailboxId(c.mail)])).rows[0].n,
    username: user,
    configured: !!c.key,
    assistance:c.assistance,
    epk: c.epk ?? {drive:true,mail:true,sort:true,summary:true},
    model: c.model,
    models,
    unreadIds,
    mailIndex: includeIndex ? (mailIndex ?? []) : undefined,
    unread: new Set(
      unreadIds
        .filter((id) => !routes.get(id)?.folder)
        .map((id) => routes.get(id)?.thread ?? -id),
    ).size,
    pending,
    failed,
    classified,
    activity: activity(),
    version: snapshot,
    sentStatus: c.sent?.status,
    edition: letters.edition,
    scan: c.cursor
      ? { total: c.cursor.total, remaining: c.cursor.remaining }
      : null,
    mail: !!c.mail,
    smtpHost: smtpHost(c.mail),
    host: c.mail?.host || '',
    user: c.mail?.user || '',
    autoAI: !!c.autoAI,
    fullHistory: !!c.fullHistory,
    historyRemaining,
    autoBand: !!c.autoBand,
    artistAuto: c.artistAuto !== false,
    checked: c.checked,
    error: c.error,
    count,
    busy,
  }
}
function check(value, status = 400) {
  if (!value) throw Object.assign(Error('Invalid request'), { status })
}
const label = (s, n = 100) =>
  typeof s === 'string' ? s.trim().slice(0, n) : ''
async function promote(id, details, automatic = false) {
  const cx = await db.connect()
  try {
    await cx.query('BEGIN')
    const {
      rows: [row],
    } = await cx.query(
      "SELECT * FROM inbound WHERE id=$1 AND decision='review' FOR UPDATE",
      [id],
    )
    check(row, 409)
    const {
      rows: [{ state }],
    } = await cx.query(
      'SELECT state FROM bucko_workspace WHERE id=1 FOR UPDATE',
    )
    const { message: m, analysis: a } = row
    const name = label(details.name)
    check(name)
    const candidate = artistFor(state.artists, m.email, name)
    // Keep an intentionally deleted profile out of automatic re-imports.
    if (
      automatic &&
      !candidate &&
      state.artists.some(
        (b) =>
          b.deleted &&
          b.name.trim().toLowerCase() === name.toLowerCase() &&
          b.email.trim().toLowerCase() === m.email.trim().toLowerCase(),
      )
    ) {
      await cx.query('ROLLBACK')
      return
    }
    const group =
      candidate && candidate.name.toLowerCase() === name.toLowerCase()
        ? candidate
        : undefined
    const index = state.artists.length
    const match = group?.group ?? index
    state.artists.push({
      id: index,
      group: match,
      name: group?.name || name,
      city: group?.city || label(details.city),
      email: m.email,
      sender: m.sender,
      to: m.to,
      subject: m.subject,
      body: m.body,
      time: new Date(row.received_at).toLocaleDateString('de-DE', {
        day: '2-digit',
        month: '2-digit',
      }),
      song: '',
      mailTags: a.genres,
      bandTags: group?.bandTags ?? a.genres,
      rating: group?.rating ?? 0,
      status: 0,
      dates: a.dates,
      folder: 0,
      star: row.starred,
      unread: row.unread,
      category: a.type,
      receivedId: id,
      receivedAt: row.received_at,
      source: a.source,
      note: group?.note ?? '',
      history: [
        (automatic ? 'Automatisch zugeordnet' : 'Manuell übernommen') +
          ' · ' +
          a.source +
          ' · ' +
          a.evidence,
      ],
      importId: id,
      automatic,
    })
    await cx.query(
      'UPDATE bucko_workspace SET state=$1,revision=revision+1 WHERE id=1',
      [state],
    )
    await cx.query(
      "UPDATE inbound SET decision='accepted',queued=false,booking_index=$1 WHERE id=$2",
      [index, id],
    )
    await cx.query('COMMIT')
    version++
  } catch (e) {
    await cx.query('ROLLBACK')
    throw e
  } finally {
    cx.release()
  }
}
async function ingest(m, c, validity = null, uid = null, backfill = false) {
  const a = local(m)
  const { history, analyze: eligible } = relevance(m, a)
  const when = Number.isFinite(Date.parse(m.received))
    ? new Date(m.received)
    : new Date()
  const { detail, ...stored } = m
  const rule = backfill ? undefined : c.senderRules.find(r => matchesFilter(r,m,c.mail?.user))
  const blocked = rule?.folder === 4
  const queued =
    !blocked &&
    !!(c.key && c.autoAI && (!backfill || eligible || c.fullHistory))
  const cx = await db.connect()
  try {
    await cx.query('BEGIN')
    const {
      rowCount,
      rows: [added],
    } = await cx.query(
      'INSERT INTO inbound(fingerprint,message,analysis,validity,uid,queued,received_at,unread,starred,historical,eligible,dated) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true) ON CONFLICT DO NOTHING RETURNING id',
      [
        m.key,
        stored,
        a,
        validity,
        uid,
        queued,
        when,
        !m.seen,
        !!m.flagged,
        history,
        eligible,
      ],
    )
    if (rowCount) {
      const id = await letters.save(m, added.id, cx)
      if (id && rule) {
        if (blocked) await trashFrom(cx, [id], rule.imap ? mailboxId(c.mail) : '')
        else await cx.query('UPDATE letters SET manual_folder=$1 WHERE id=$2', [rule.folder,id])
      }
    }
    await cx.query('COMMIT')
    if (rowCount) {
      letters.invalidate()
      if (!validity) void letters.processThreads()
      if (queued) void work()
    }
    return !!rowCount
  } catch (e) {
    await cx.query('ROLLBACK')
    throw e
  } finally {
    cx.release()
  }
}
let busy = false,
  working = false,
  automationEpoch = 0,
  current = 0,
  interactive = 0,
  version = Date.now()
const activity = () => ({ current, interactive, busy, working, artists: profiles.activity() })
async function runInteractive(fn) {
  interactive++
  try {
    return await fn()
  } finally {
    interactive--
  }
}
async function analyzeIncoming(row, c, automatic=false) {
  const m = row.message
  const {
    rows: [workspace],
  } = await query(
    "select state->'artists' as artists,state->'events' as events from bucko_workspace where id=1",
  )
  const threads=eligibleThreads((await letters.catalogue()).threads,c)
  const group=threads.find(t=>t.group.some(x=>x.inbound===row.id))?.group||[]
  const tools=workspaceTools(workspace.artists,workspace.events,threads,new Set(group.map(x=>x.id)))
  const known = artistFor(workspace.artists, m.email)
  const a = await analyze(
    c.key,
    {
      ...m,
      conversation:conversationInput(group.filter(x=>x.inbound!==row.id)),capabilities:tools,guard:async()=>{const now=await config();return now.key===c.key && now.fullHistory===c.fullHistory && (!automatic||now.autoAI)},
      memory: c.memory,
      promptRules: c.promptRules,
      known:
        known?.manual || known?.cityEdited
          ? { name: known.name, city: known.city }
          : undefined,
    },
    '',
    fetch,
    c.model,
  )
  if (known?.manual && !a.band && a.type === 'booking') a.band = known.name
  return a
}
async function classify(row, c, automatic) {
  const m = row.message
  const a = await analyzeIncoming(row, c,automatic)
  const currentSettings=await config()
  if(currentSettings.key!==c.key|| (automatic&&!currentSettings.autoAI))return
  const rel = relevance(m, a)
  const { rowCount } = await query(
    "UPDATE inbound SET analysis=$1,queued=false,historical=$3,eligible=$4 WHERE id=$2 AND (decision='review' OR ($5 AND decision IN ('accepted','archived')))",
    [a, row.id, rel.history, rel.analyze, !!c.fullHistory],
  )
  letters.invalidate()
  if (
    rowCount &&
    automatic &&
    row.decision === 'review' &&
    c.autoBand && currentSettings.autoBand &&
    !rel.history &&
    a.type === 'booking' &&
    a.confidence >= 0.92 &&
    a.band &&
    a.evidence &&
    m.email
  ) {
    await promote(row.id, { name: a.band, city: a.city }, true)
  }
}
// Single durable queue. Never promote a reply, confirmation or cancellation.
async function work() {
  if (working) return
  working = true
  try {
    while (true) {
      const c = await config()
      if (!c.key || !c.autoAI) break
      const {
        rows: [row],
      } = await query(
        "SELECT id,message,decision FROM inbound WHERE queued AND (decision='review' OR ($1 AND decision IN ('accepted','archived'))) ORDER BY received_at DESC,id DESC LIMIT 1",
        [!!c.fullHistory],
      )
      if (!row) break
      current = row.id
      try {
        await classify(row, c, true)
      } catch {
        await query(
          "UPDATE inbound SET queued=false,analysis=analysis||$2::jsonb WHERE id=$1 AND decision<>'trash' AND queued",
          [row.id, { failed: true }],
        )
        version++
      } finally {
        current = 0
      }
    }
  } catch {
    console.error('Queue unavailable')
  } finally {
    working = false
  }
}
const letters = library({
  artistChecks: () => profiles.read(),
  db,
  config,
  changed: () => version++,
  runInteractive,
  check,
})
const dispatch = outgoing({ query, letters, check })
const photos = coverQueue({ db, letters, check })
const bios = bandBios({query,letters,config,runInteractive})
const profiles = profileChecks({query,letters,config,runInteractive,check,search:(b,c)=>researchWeb(b,c,[])})
const reviewCovers=coverReview({query,letters,config,runInteractive,profiles})
const materialRoute = materials({query,check,config,runInteractive,letters,profiles})
const research = artistResearch({
  profiles,
  bios,
  onResearch: () => void photos.refresh(),
  db,
  config,
  letters,
  check,
  runInteractive,
  changed: () => version++,
})
async function syncContacts(client, c) {
  if (!client) {
    await query(
      "UPDATE bucko_settings SET sent_state=coalesce(sent_state,'{}'::jsonb)||$1::jsonb WHERE id=1",
      [{ status: 'error' }],
    )
    return
  }
  const { contacts, state, folder } = await collectSent(
    client,
    c.sent,
    c.mail.user,
  )
  if (contacts.length) {
    await query(
      "INSERT INTO contacts(address,label,manual) SELECT address,label,false FROM jsonb_to_recordset($1::jsonb) AS x(address text,label text) ON CONFLICT(address) DO UPDATE SET label=coalesce(nullif(excluded.label,''),contacts.label),updated_at=now() WHERE NOT contacts.manual",
      [JSON.stringify(contacts)],
    )
    version++
  }
  if (folder) {
    try {
      state.recipientBefore = await letters.repairRecipients(
        client,
        c.sent,
        state,
      )
    } catch {
      // Retry the same batch later without blocking delivery of new sent mail.
      if (state.validity === c.sent?.validity)
        state.recipientBefore = c.sent.recipientBefore
      console.error('Could not restore sent recipient headers')
    }
  }
  await query('UPDATE bucko_settings SET sent_state=$1 WHERE id=1', [state])
  if (folder)
    await scanInbox(
      client,
      c.outbox?.folder === folder ? c.outbox : null,
      decode,
      (m) => letters.save(m),
      (s) =>
        query('UPDATE bucko_settings SET outbox_state=$1 WHERE id=1', [
          { ...s, folder },
        ]),
      folder,
    )
}
async function sync() {
  if (busy) return
  busy = true
  try {
    let c = await config(),
      epoch = automationEpoch
    if (!c.mail) return
    await readInbox(
      c.mail,
      c.cursor,
      async (m, v, uid, back) => {
        if (epoch !== automationEpoch) {
          epoch = automationEpoch
          c = await config()
        }
        return ingest(m, c, v, uid, back)
      },
      (s) => query('UPDATE bucko_settings SET cursor_state=$1 WHERE id=1', [s]),
      (client) => syncContacts(client, c),
      async (client) => {
        await letters.repair(client)
        if (await flushTrash(db, client, c.mail)) version++
      },
    )
    void letters.processThreads()
    await query(
      'UPDATE bucko_settings SET sync_error=false,last_check=now() WHERE id=1',
    )
  } catch {
    await query(
      'UPDATE bucko_settings SET sync_error=true,last_check=now() WHERE id=1',
    ).catch(() => {})
  } finally {
    busy = false
  }
}
const failures = []
const app = createServer(async (req, res) => {
  function reply(code, json) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(json))
  }
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob: 'self'; font-src data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  )
  if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000')
  try {
    const url = new URL(req.url, origin),
      path = url.pathname,
      get = req.method === 'GET'
    if (get && path === '/health') {
      await query('SELECT 1')
      return reply(200, { ok: true })
    }
    if (get && path === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end(html)
    }
    const material = path.match(/^\/api\/materials\/(\d+)(?:\/(import|cover|[a-f0-9-]{36})(\/preview)?)?$/)
    const upload = !get && material && !material[2]
    if (!get)
      check(
        req.method === 'POST' &&
          req.headers.origin === origin &&
          (upload ? req.headers['content-type']?.startsWith('multipart/form-data;') : req.headers['content-type'] === 'application/json'),
        403,
      )
    const session = digest(
      (req.headers.cookie || '')
        .split(';')
        .map((x) => x.trim())
        .find((x) => x.startsWith(cookie + '='))
        ?.slice(cookie.length + 1) || '',
    )
    const login = path === '/api/login' && !get
    if (get && path === '/api/session') {
      const { rowCount } = await query(
        'SELECT 1 FROM bucko_sessions WHERE digest=$1 AND account=$2 AND expires>now()',
        [session, account],
      )
      return reply(200, { active: !!rowCount })
    }
    if (!login) {
      const { rowCount } = await query(
        'SELECT 1 FROM bucko_sessions WHERE digest=$1 AND account=$2 AND expires>now()',
        [session, account],
      )
      check(rowCount, 401)
    }
    let body = {}
    if (!get && !upload) {
      const parts = []
      let n = 0
      for await (const part of req) {
        check((n += part.length) < (login ? 4096 : 12582912), 413)
        parts.push(part)
      }
      try {
        body = JSON.parse(Buffer.concat(parts).toString())
      } catch {
        check(false)
      }
      check(body && typeof body === 'object')
    }
    if (material) return await materialRoute({match:material,req,res,get,body,reply})
    const setCookie = (value, ttl) =>
      res.setHeader(
        'Set-Cookie',
        cookie +
          '=' +
          value +
          '; Path=/; HttpOnly; SameSite=Strict' +
          (ttl === null ? '' : '; Max-Age=' + ttl) +
          (secure ? '; Secure' : ''),
      )
    if (login) {
      while (failures[0] < Date.now() - 60000) failures.shift()
      check(failures.length < 12, 429)
      const attempt = digest(String(body.user) + '\n' + String(body.password))
      if (!timingSafeEqual(Buffer.from(attempt), Buffer.from(account))) {
        failures.push(Date.now())
        return reply(401, {})
      }
      const token = randomBytes(32).toString('base64url')
      await query(
        'DELETE FROM bucko_sessions WHERE expires<now() OR account<>$1',
        [account],
      )
      await query(
        "INSERT INTO bucko_sessions(digest,expires,account) VALUES($1,now()+interval '180 days',$2)",
        [digest(token), account],
      )
      setCookie(token, body.remember === false ? null : 180 * 86400)
      return reply(200, { ok: true })
    }
    if (path === '/api/logout' && !get) {
      await query('DELETE FROM bucko_sessions WHERE digest=$1 OR $2', [
        session,
        body.all === true,
      ])
      setCookie('', 0)
      return reply(200, {})
    }
    if (path === '/api/sender-rule' && !get) {
      const result = await saveSenderRule(db, check, await config(), body, letters)
      automationEpoch++
      letters.invalidate()
      if (result.pending) void sync()
      return reply(200, result)
    }
    const webCover = path.match(/^\/api\/web-covers\/(\d+)$/)
    if (webCover && !get)
      return await photos.route(Number(webCover[1]), body, reply)
    if (/^\/api\/(letters|files|covers)(\/|$)/.test(path))
      return await letters.route(path, get, body, res, reply)
    const artist = path.match(/^\/api\/research\/(\d+)$/)
    if (artist) return await research.route(Number(artist[1]), get, reply, body)
    if (path === '/api/workspace') {
      if (get) {
        const researchEdition = research.edition+profiles.edition
        const {
          rows: [w],
        } = await query(
          'SELECT revision, CASE WHEN revision=$1 THEN NULL ELSE state END AS state FROM bucko_workspace WHERE id=1',
          [
            Number(url.searchParams.get('research')) === researchEdition
              ? Number(url.searchParams.get('rev') ?? -1)
              : -1,
          ],
        )
        if (w.state?.artists.some((b) => b.importId && !b.receivedAt)) {
          const { rows } = await query(
            "select id,received_at,analysis->>'source' as source from inbound where decision='accepted'",
          )
          const links = new Map(rows.map((row) => [row.id, row]))
          for (const b of w.state.artists) {
            const row = links.get(b.importId)
            if (row) {
              b.receivedAt = row.received_at
              b.source = row.source
            }
          }
        }
        if (w.state) {await profiles.enrich(w.state.artists); await research.enrich(w.state.artists)}
        return reply(200, {
          ...w,
          researchEdition,
          config: await publicConfig(url.searchParams.get('mailVersion')),
        })
      }
      const s = body.state
      check(
        Array.isArray(s?.artists) &&
          Array.isArray(s?.drafts) &&
          Array.isArray(s?.events),
      )
      check(
        s.artists.every(
          (b, i) =>
            b.id === i &&
            Array.isArray(b.history) &&
            typeof b.name === 'string' &&
            b.name.trim() &&
            typeof b.email === 'string' &&
            Array.isArray(b.bandTags) &&
            Array.isArray(b.mailTags),
        ),
      )
      check(
        s.events.every(
          (e) =>
            Number.isInteger(e.band) &&
            s.artists[e.band] &&
            [0, 1, 2].includes(e.kind) &&
            /^\d{4}-\d{2}-\d{2}$/.test(e.date),
        ),
      )
      await research.save(s, body.revision)
      return reply(200, { revision: body.revision + 1 })
    }
    if (path === '/api/activity' && get)
      return reply(200, { ...activity(), version })
    if (path === '/api/contacts') {
      if (get) {
        const { rows } = await query(
          'SELECT address,label,manual FROM contacts ORDER BY manual DESC,updated_at DESC,address',
        )
        return reply(200, rows)
      }
      const email = address(body.address)
      check(email)
      if (body.remove)
        await query('DELETE FROM contacts WHERE address=$1', [email])
      else if (
        body.previous !== undefined &&
        address(body.previous) !== email
      ) {
        const previous = address(body.previous)
        check(previous)
        try {
          const updated = await query(
            'UPDATE contacts SET address=$1,label=$2,manual=true,updated_at=now() WHERE address=$3',
            [email, label(body.label, 120), previous],
          )
          check(updated.rowCount === 1, 409)
        } catch (e) {
          if (e.code === '23505') check(false, 409)
          throw e
        }
      } else
        await query(
          'INSERT INTO contacts(address,label,manual) VALUES ($1,$2,true) ON CONFLICT(address) DO UPDATE SET label=$2,manual=true,updated_at=now()',
          [email, label(body.label, 120)],
        )
      version++
      return reply(200, {})
    }
    if (path === '/api/check-key' && !get) {
      const c = await config()
      const model = body.model || c.model
      const key = label(body.key, 512) || c.key
      check(key && models.includes(model))
      const status = await probe(key, model)
      if (body.test && status === 'ok') {
        try {
          await runInteractive(() =>
            analyze(
              key,
              { subject: 'Test', body: 'Systemtest ohne Maildaten.' },
              '',
              fetch,
              model,
            ),
          )
          return reply(200, { status: 'verified' })
        } catch (e) {
          return reply(200, { status: 'generation', apiStatus: e.apiStatus })
        }
      }
      return reply(200, { status })
    }
    if (path === '/api/band-check' && !get) {
      const c = await config()
      check(c.key && Number.isSafeInteger(body.thread))
      const { threads } = await letters.catalogue()
      const thread = threads.find((t) => t.id === body.thread)
      check(thread, 404)
      const band = await runInteractive(() =>
        inspectBand(c, thread.group, label(body.hint, 500)),
      )
      return reply(200, { band })
    }
    if (path === '/api/apply-prompts' && !get) {
      const c = await config()
      check(
        c.key &&
          c.promptRules?.some((r) => r.enabled) &&
          Number.isInteger(body.id),
      )
      const {
        rows: [row],
      } = await query(
        "select id,message from inbound where id=$1 and not queued and decision in ('review','accepted','archived')",
        [body.id],
      )
      check(row, 409)
      const result = await runInteractive(() => analyzeIncoming(row, c))
      // Only refresh additional labels. Preserve classification, folders and the calendar.
      await query(
        'update inbound set analysis=analysis||$2::jsonb where id=$1',
        [row.id, { ruleHits: result.ruleHits }],
      )
      letters.invalidate()
      return reply(200, { count: result.ruleHits.length })
    }
    if (path === '/api/reclassify' && !get) {
      const c = await config()
      check(c.key && c.autoAI && !working, 409)
      const { rowCount } = await query(
        "UPDATE inbound SET queued=true WHERE decision IN ('review','accepted','archived') AND ($2 OR (decision='review' AND eligible)) AND NOT queued AND (analysis->>'model' IS DISTINCT FROM $1 OR analysis->>'failed'='true')",
        [c.model, !!c.fullHistory],
      )
      version++
      void work()
      return reply(200, { added: rowCount })
    }
    if (path === '/api/marketing/decision' && !get)
      return reply(200, await marketing.decide(body, check))
    if (path === '/api/marketing/search' && !get) {
      check(
        typeof body.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(body.date),
      )
      return reply(200, await marketing.inspect(body.date))
    }
    if (path === '/api/marketing' && !get)
      return reply(200, await marketing.manual(body, check))
    if (path === '/api/settings' && !get) {
      check(!busy || (!body.mail && !body.disconnect), 409)
      const c = await config()
      const key = body.removeKey ? '' : label(body.key, 512) || c.key
      const mail = body.disconnect
        ? null
        : body.mail
          ? {
              host: label(body.mail.host, 255),
              user: label(body.mail.user, 256),
              password: body.mail.password,
            }
          : c.mail
      if (mail)
        check(
          mail.host &&
            mail.user &&
            typeof mail.password === 'string' &&
            mail.password,
        )
      const model = body.model || c.model
      check(models.includes(model))
      check(
        body.memory === undefined ||
          (typeof body.memory === 'string' && body.memory.length <= 1600),
      )
      if (body.memory !== undefined)
        check((c.memory || '') === (body.previousMemory || ''), 409)
      let promptRules = c.promptRules || []
      if (body.promptRules !== undefined) {
        check(
          JSON.stringify(body.previousRules || []) ===
            JSON.stringify(promptRules),
          409,
        )
        check(Array.isArray(body.promptRules) && body.promptRules.length <= 20)
        promptRules = body.promptRules.map((r) => {
          check(
            typeof r?.prompt === 'string' &&
              r.prompt.trim() &&
              r.prompt.length <= 1600 &&
              typeof r.enabled === 'boolean',
          )
          return { prompt: r.prompt.trim(), enabled: r.enabled }
        })
        check(
          new Set(promptRules.map((r) => r.prompt)).size === promptRules.length,
        )
        check(
          promptRules.reduce((total, r) => total + r.prompt.length, 0) <= 12000,
        )
      }
      check(
        body.fullHistory === undefined || typeof body.fullHistory === 'boolean',
      )
      const sources =
        body.marketingSources === undefined
          ? c.marketingSources
          : marketingSources(body.marketingSources, check)
      if (sources && !key) sources.enabled = false
      if(body.epk!==undefined)check(['mail','drive','sort','summary'].every(k=>typeof body.epk?.[k]==='boolean') && (body.epk.cover===undefined || typeof body.epk.cover==='boolean'))
      const assistance=body.assistance ?? c.assistance
      check(['sites','search','pdf','calendar'].every(k=>typeof assistance[k]==='boolean'))
      const settings = {
        assistance,
        artistAuto: body.artistAuto === undefined ? c.artistAuto !== false : body.artistAuto === true,
        epk:body.epk??c.epk,
        marketingSources: sources,
        fullHistory: body.fullHistory ?? !!c.fullHistory,
        promptRules,
        memory: body.memory?.trim() ?? c.memory,
        model,
        key,
        mail,
        autoAI: !!key && body.autoAI === true,
        autoBand: !!key && body.autoAI === true && body.autoBand === true,
      }
      const reset = mail?.host !== c.mail?.host || mail?.user !== c.mail?.user
      // Commit the scope and the durable backfill queue together. A restart
      // must not lose requested work or resume a cancelled backfill.
      const enqueue =
        settings.autoAI &&
        (!c.autoAI || key !== c.key || (settings.fullHistory && !c.fullHistory))
      const narrow = !!c.fullHistory && !settings.fullHistory
      await query(
        `WITH prefs AS (
        UPDATE bucko_settings SET vault=$1,
          outbox_state=CASE WHEN $2 THEN NULL ELSE outbox_state END,
          sent_state=CASE WHEN $2 THEN NULL ELSE sent_state END,
          cursor_state=CASE WHEN $2 THEN NULL ELSE cursor_state END,
          sync_error=false WHERE id=1 RETURNING id
      )
      UPDATE inbound SET queued=NOT queued FROM prefs
      WHERE (queued AND (NOT $3 OR ($4 AND (NOT eligible OR decision<>'review'))))
        OR (NOT queued AND $5 AND decision IN ('review','accepted','archived')
            AND ($6 OR (decision='review' AND eligible))
            AND (analysis->>'source' IS DISTINCT FROM 'KI' OR analysis->>'failed'='true'))`,
        [
          seal(settings),
          reset,
          settings.autoAI,
          narrow,
          enqueue,
          settings.fullHistory,
        ],
      )
      automationEpoch++
      if (sources?.enabled) void marketing.scan()
      if (enqueue) void work()
      version++
      letters.invalidate()
      if (body.mail) void sync()
      else if (settings.autoAI) void letters.processThreads()
      return reply(200, await publicConfig())
    }
    if (path === '/api/draft-images' && !get)
      return reply(201, await uploadImage(query, check, body))
    if (get && path.startsWith('/api/draft-images/')) {
      const parts = path.split('/')
      check(parts.length === 5, 404)
      const file = await previewImage(query, check, parts[3], parts[4])
      res.writeHead(200, {
        'Content-Type': file.mime,
        'Cross-Origin-Resource-Policy': 'same-origin',
      })
      return res.end(file.content)
    }
    if (path === '/api/outgoing' && !get)
      return reply(200, await dispatch(await config(), body))
    if (path === '/api/sync' && !get) {
      void sync()
      return reply(202, {})
    }
    if (path === '/api/assistant/status' && get)
      return reply(200, { configured: !!(await config()).key })
    if (path === '/api/assistant/workspace' && !get) {
      const c = await config()
      const question = label(body.question, 1200)
      check(c.key && question)
      const { threads } = await letters.catalogue()
      const thread = body.thread
      if (thread != null)
        check(
          threads.some((t) => t.id === thread),
          404,
        )
      const {
        rows: [{ state }],
      } = await query('select state from bucko_workspace where id=1')
      const { rows: folders } = await query('select id,name from mail_folders')
      const proposal = senderProposal(question, threads, thread, c.senderRules)
      if (proposal) return reply(200, proposal)
      const lookup = thread == null && marketingIntent(question, state)
      if (lookup)
        return reply(
          200,
          await marketing.inspect(
            lookup.date,
            lookup.run && !!c.marketingSources?.enabled,
          ),
        )
      if(thread==null)await bios.forChat(state.artists,threads,await profiles.read())
      state.marketing = await marketing.links()
      const answer = await runInteractive(() =>
        workspaceChat({
          question,
          history: body.history,
          thread,
          c,
          threads,
          state,
          folders,
        }),
      )
      return reply(200, answer)
    }
    if (path === '/api/assistant' && !get) {
      const c = await config()
      check(
        c.key &&
          typeof body.question === 'string' &&
          body.question.length <= 1200 &&
          body.context,
        400,
      )
      return reply(
        200,
        await runInteractive(() =>
          chat(
            c.key,
            {
              ...body,
              context: {
                ...body.context,
                memory: c.memory,
                promptRules: c.promptRules,
              },
            },
            c.model,
          ),
        ),
      )
    }
    if (path === '/api/find' && !get) {
      const term = label(body.term, 160)
      const offset = body.offset ?? 0
      check(Number.isSafeInteger(offset) && offset >= 0)
      const found = term
        ? findMail(
            (await letters.catalogue()).threads,
            term,
            offset,
            await searchArtists(),
          )
        : { rows: [], total: 0 }
      return reply(
        200,
        body.offset === undefined ? found.rows.filter((r) => r.id) : found,
      )
    }
    const filtering = path === '/api/review/filter' && !get
    if ((path === '/api/review' && get) || filtering) {
      const p = url.searchParams
      const folder = Number(p.get('folder') || 0)
      const hits = filtering
        ? folderHits(
            await letters.catalogue(),
            folder,
            label(body.term, 160),
            await searchArtists(),
          )
        : null
      if (hits && (folder === 2 || folder === 4))
        return reply(200, { hits: [...hits], rows: [] })
      const routes = p.has('folder') ? await letters.routing(hits) : null
      const category = p.get('category')
      const matches = routes
        ? [...routes]
            .filter(
              ([, r]) =>
                r.folder === folder && (!category || r.tag === category),
            )
            .map(([id]) => id)
        : null
      const { rows } = await query(
        `SELECT id,message,analysis,decision,unread,starred,queued,received_at,historical FROM inbound
       WHERE decision=$1 AND ($2='' OR analysis->>'type'=$2) AND ($3<>1 OR unread) AND ($3<>2 OR starred)
       AND ($4='' OR historical=($4='older')) AND ($5=0 OR id=$5)
       AND ($8::int[] IS NULL OR id=any($8) OR ($9 AND NOT EXISTS(SELECT 1 FROM letters l WHERE l.inbound_id=inbound.id)))
       ORDER BY historical ASC,
       CASE WHEN $6 THEN received_at END ASC, received_at DESC,id DESC LIMIT 100 OFFSET $7`,
        [
          p.get('archived') === '1' ? 'archived' : 'review',
          routes ? '' : category || '',
          Number(p.get('tab') || 0),
          p.get('period') || '',
          Number(p.get('one') || 0),
          p.get('asc') === '1',
          Math.max(0, Number(p.get('offset')) || 0),
          matches,
          !hits && !folder && !category,
        ],
      )
      return reply(200, hits ? { rows, hits: [...hits] } : rows)
    }
    if (path === '/api/import' && !get) {
      const raw = Buffer.from(body.source, 'base64')
      check(raw.length && raw.length <= 5242880, 413)
      const m = await decode(raw)
      check(m.email && (m.body || m.detail.files.length))
      return reply(200, { added: await ingest(m, await config()) })
    }
    if (path === '/api/review' && !get) {
      const id = body.id
      if (body.action === 'accept') await promote(id, body)
      else if (body.action === 'analyze') {
        const c = await config()
        check(c.key)
        const {
          rows: [r],
        } = await query(
          "SELECT id,message FROM inbound WHERE id=$1 AND decision='review' AND NOT queued",
          [id],
        )
        check(r)
        await runInteractive(() => classify(r, c, false))
      } else if (body.action === 'threadRead') {
        check(Number.isSafeInteger(id) && typeof body.unread === 'boolean')
        const { threads } = await letters.catalogue()
        const thread = threads.find((t) =>
          t.group.some((m) => m.inbound === id),
        )
        // Only mark letters already present when the reader opened.
        const viewed = new Set(Array.isArray(body.viewed) ? body.viewed : [])
        const ids = thread
          ? thread.group
              .map((m) => m.inbound)
              .filter((n) => n && (n === id || viewed.has(n)))
          : [id]
        await query(
          "UPDATE inbound SET unread=$2 WHERE id=ANY($1::int[]) AND decision='review'",
          [ids, body.unread],
        )
      } else if (body.action === 'flags') {
        check(
          typeof body.unread === 'boolean' || typeof body.starred === 'boolean',
        )
        await query(
          "UPDATE inbound SET unread=coalesce($2,unread),starred=coalesce($3,starred) WHERE id=$1 AND decision='review'",
          [id, body.unread, body.starred],
        )
      } else {
        check(['archived', 'review'].includes(body.action))
        await query(
          "UPDATE inbound SET decision=$1,queued=false WHERE id=$2 AND decision in ('archived','review')",
          [body.action, id],
        )
      }
      version++
      return reply(200, {})
    }
    reply(404, {})
  } catch (e) {
    reply(e.status || 500, {})
  }
})
await query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
await query(
  'INSERT INTO bucko_settings(id,vault) VALUES(1,$1) ON CONFLICT DO NOTHING',
  [seal({ key: '', mail: null })],
)
await config()
// Re-date old snapshots from their Date headers, then age items daily in Berlin.
async function updateDates(initial) {
  let last = 0
  for (;;) {
    const { rows } = await query(
      "SELECT id,message->>'received' AS received,received_at,analysis FROM inbound WHERE id>$1 AND (NOT dated OR ($2 AND NOT historical)) ORDER BY id LIMIT 500",
      [last, !initial],
    )
    if (!rows.length) break
    for (const row of rows) {
      const when = Number.isFinite(Date.parse(row.received))
        ? new Date(row.received)
        : row.received_at
      const r = relevance({ received: when }, row.analysis)
      if (initial || r.history)
        await query(
          'UPDATE inbound SET historical=$1,eligible=$2,received_at=$3,dated=true WHERE id=$4',
          [r.history, r.analyze, when, row.id],
        )
      last = row.id
    }
  }
  version++
}
await updateDates(true)
let lastDay = ''
setInterval(async () => {
  if (lastDay !== day())
    try {
      await updateDates(false)
      letters.invalidate()
      lastDay = day()
    } catch {}
}, 60000).unref()
app.listen(Number(process.env.PORT || 8080), '0.0.0.0', () =>
  console.log('Bucko ready'),
)
process.on('SIGTERM', () => {
  app.close(() => db.end().then(() => process.exit(0)))
  setTimeout(() => process.exit(0), 10000).unref()
})
// Single app instance. Never repeat an interrupted, potentially billed request.
await query("update artist_research set status='failed' where status='running'")
await query("update web_covers set status='queued' where status='running'")
setInterval(
  () =>
    void pruneImages(query).catch(() =>
      console.warn('Draft image cleanup failed'),
    ),
  3600000,
).unref()
setInterval(marketing.scan, 3600000).unref()
void marketing.scan()
setInterval(photos.refresh, 60000).unref()
void photos.refresh()
await query("update artist_bios set status='failed' where status='running'")
const scanArtists = async () => {
  try {
    if(await profiles.scan()) await bios.scan(await profiles.read())
    await reviewCovers()
  } catch { console.warn('Artist summaries unavailable') }
}
setInterval(scanArtists, 20000).unref()
void scanArtists()
setInterval(research.work, 30000).unref()
void research.work()
setInterval(work, 15000).unref()
void work()
// Also check pending thread work for imported mail when IMAP is offline.
setInterval(() => void letters.processThreads(), 300000).unref()
setInterval(sync, 300000).unref()
void sync()

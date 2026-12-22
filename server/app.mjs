import { createServer } from 'node:http'
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { analyze, chat, decode, digest, local, readInbox } from './organize.mjs'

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
  return {
    ...unseal(row.vault),
    cursor: row.cursor_state,
    checked: row.last_check,
    error: row.sync_error,
  }
}
async function publicConfig() {
  const c = await config()
  const {
    rows: [{ count }],
  } = await query(
    "SELECT count(*)::int AS count FROM inbound WHERE decision='review'",
  )
  return {
    username: user,
    configured: !!c.key,
    mail: !!c.mail,
    host: c.mail?.host || '',
    user: c.mail?.user || '',
    autoAI: !!c.autoAI,
    autoBand: !!c.autoBand,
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
    const group = state.artists.find(
      (b) =>
        b.name.toLowerCase() === name.toLowerCase() &&
        b.email.toLowerCase() === m.email.toLowerCase(),
    )
    const index = state.artists.length
    const match = group?.group ?? index
    state.artists.push({
      id: index,
      group: match,
      name,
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
      star: false,
      unread: true,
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
      "UPDATE inbound SET decision='accepted',booking_index=$1 WHERE id=$2",
      [index, id],
    )
    await cx.query('COMMIT')
  } catch (e) {
    await cx.query('ROLLBACK')
    throw e
  } finally {
    cx.release()
  }
}
async function ingest(m, c, validity = null, uid = null) {
  const {
    rows: [row],
  } = await query(
    'INSERT INTO inbound(fingerprint,message,analysis,validity,uid) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id',
    [m.key, m, local(m), validity, uid],
  )
  if (!row) return false
  if (c.key && c.autoAI) {
    try {
      const a = await analyze(c.key, m)
      if (local(m).type === 'spam') a.type = 'spam'
      await query(
        "UPDATE inbound SET analysis=$1 WHERE id=$2 AND decision='review'",
        [a, row.id],
      )
      if (
        c.autoBand &&
        a.type === 'booking' &&
        a.confidence >= 0.92 &&
        a.band &&
        a.evidence &&
        m.email
      ) {
        await promote(row.id, { name: a.band, city: a.city }, true)
      }
    } catch {
      await query(
        "UPDATE inbound SET analysis=analysis || '{\"failed\":true}'::jsonb WHERE id=$1 AND decision='review'",
        [row.id],
      )
    }
  }
  return true
}
let busy = false
async function sync() {
  if (busy) return
  busy = true
  try {
    const c = await config()
    if (!c.mail) return
    await readInbox(
      c.mail,
      c.cursor,
      (m, v, uid) => ingest(m, c, v, uid),
      (s) => query('UPDATE bucko_settings SET cursor_state=$1 WHERE id=1', [s]),
    )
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
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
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
    if (!get)
      check(
        req.method === 'POST' &&
          req.headers.origin === origin &&
          req.headers['content-type'] === 'application/json',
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
    if (!get) {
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
    const setCookie = (value, ttl) =>
      res.setHeader(
        'Set-Cookie',
        cookie +
          '=' +
          value +
          '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
          ttl +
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
        "INSERT INTO bucko_sessions(digest,expires,account) VALUES($1,now()+interval '30 days',$2)",
        [digest(token), account],
      )
      setCookie(token, 2592000)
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
    if (path === '/api/workspace') {
      if (get) {
        const {
          rows: [w],
        } = await query(
          'SELECT revision, CASE WHEN revision=$1 THEN NULL ELSE state END AS state FROM bucko_workspace WHERE id=1',
          [Number(url.searchParams.get('rev') ?? -1)],
        )
        return reply(200, { ...w, config: await publicConfig() })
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
      const { rowCount } = await query(
        'UPDATE bucko_workspace SET state=$1,revision=revision+1 WHERE id=1 AND revision=$2',
        [
          { artists: s.artists, events: s.events, drafts: s.drafts },
          body.revision,
        ],
      )
      check(rowCount, 409)
      return reply(200, { revision: body.revision + 1 })
    }
    if (path === '/api/settings' && !get) {
      check(!busy, 409)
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
      const settings = {
        key,
        mail,
        autoAI: !!key && body.autoAI === true,
        autoBand: !!key && body.autoAI === true && body.autoBand === true,
      }
      const reset = mail?.host !== c.mail?.host || mail?.user !== c.mail?.user
      await query(
        'UPDATE bucko_settings SET vault=$1,cursor_state=CASE WHEN $2 THEN NULL ELSE cursor_state END,sync_error=false WHERE id=1',
        [seal(settings), reset],
      )
      if (body.mail) void sync()
      return reply(200, await publicConfig())
    }
    if (path === '/api/sync' && !get) {
      void sync()
      return reply(202, {})
    }
    if (path === '/api/assistant/status' && get)
      return reply(200, { configured: !!(await config()).key })
    if (path === '/api/assistant' && !get) {
      const c = await config()
      check(
        c.key &&
          typeof body.question === 'string' &&
          body.question.length <= 1200 &&
          body.context,
        400,
      )
      return reply(200, await chat(c.key, body))
    }
    if (path === '/api/review' && get) {
      const { rows } = await query(
        'SELECT id,message,analysis,decision FROM inbound WHERE decision=$1 ORDER BY id DESC LIMIT 100',
        [url.searchParams.get('archived') === '1' ? 'archived' : 'review'],
      )
      return reply(200, rows)
    }
    if (path === '/api/import' && !get) {
      const raw = Buffer.from(body.source, 'base64')
      check(raw.length && raw.length <= 5242880, 413)
      const m = await decode(raw)
      check(m.email && m.body)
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
          "SELECT message FROM inbound WHERE id=$1 AND decision='review'",
          [id],
        )
        check(r)
        const a = await analyze(c.key, r.message)
        await query(
          "UPDATE inbound SET analysis=$1 WHERE id=$2 AND decision='review'",
          [a, id],
        )
      } else {
        check(['archived', 'review'].includes(body.action))
        await query(
          "UPDATE inbound SET decision=$1 WHERE id=$2 AND decision<>'accepted'",
          [body.action, id],
        )
      }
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
app.listen(Number(process.env.PORT || 8080), '0.0.0.0', () =>
  console.log('Bucko ready'),
)
setInterval(sync, 300000).unref()
void sync()

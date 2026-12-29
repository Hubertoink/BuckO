import { get } from 'node:https'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import ipaddr from 'ipaddr.js'
import { parse } from 'parse5'
import { imageInfo } from './media.mjs'
import { identity, publicURL, artistHint } from './research.mjs'
import { digest } from './organize.mjs'

const cleanName = (s) =>
  String(s || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\d]/gu, '')
const artistName = (s) =>
  typeof s === 'string' &&
  !/[@<>\r\n]|https?:|www\.|\d{7}/i.test(s) &&
  s.length <= 100 &&
  cleanName(s).length >= 2
    ? s.trim()
    : ''
const mediaSite =
  /(^|\.)(bandcamp\.com|open\.spotify\.com|soundcloud\.com|music\.apple\.com|backstagepro\.de|youtube\.com)$/
const skipImage =
  /favicon|spacer|placeholder|default[-_](?:artist|avatar|image)|tracking|pixel\.|\/logo[.-]/i

function validURL(input) {
  const u = new URL(input)
  if (
    u.protocol !== 'https:' ||
    u.port ||
    u.username ||
    u.password ||
    u.href.length > 2500 ||
    isIP(u.hostname) ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) ||
    /\.(local|internal|localhost|lan|home|invalid|test|example)$/.test(
      u.hostname,
    )
  )
    throw Error('Address')
  return u
}
// Pin one public IP per TLS connection. Revalidate every redirect. No session,
// authorization, cookies, mail headers, JavaScript or subresource loading.
export async function download(input, type, signal, redirects = 3) {
  const u = validURL(input)
  const page = type === 'page' || type === 'artist-page'
  const asset = type === 'epk-file'
  const { address } = await lookup(u.hostname, { family: 4 })
  if (
    ipaddr.parse(address).range() !== 'unicast' ||
    /^192\.0\.0\./.test(address)
  )
    throw Error('Address')
  const response = await new Promise((resolve, reject) => {
    get(
      u,
      {
        signal,
        agent: false,
        family: 4,
        lookup: (_host, _options, done) => done(null, address, 4),
        headers: {
          'User-Agent': 'Bucko/1.0 (public artist information)',
          Accept: asset ? 'image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain' :
            type === 'artist-page'
              ? 'text/html, application/pdf'
              : page ? 'text/html'
              : type === 'image'
                ? 'image/jpeg,image/png,image/webp'
                : 'application/json',
          'Accept-Encoding': 'identity',
        },
      },
      resolve,
    ).on('error', reject)
  })
  const { headers, statusCode } = response
  if (
    [301, 302, 303, 307, 308].includes(statusCode) &&
    headers.location &&
    redirects > 0
  ) {
    response.destroy()
    const next = new URL(headers.location,u)
    if((type==='artist-page'||asset) && (next.hostname.replace(/^www\./,'')!==u.hostname.replace(/^www\./,'') || next.search || next.hash))throw Error('Redirect')
    return download(next, type, signal, redirects - 1)
  }
  const mime = (headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  const webPDF = type === 'artist-page' && mime === 'application/pdf'
  const limit = asset ? 32 * 1024 * 1024 : webPDF ? 16 * 1024 * 1024 :
    type === 'image' ? 4 * 1024 * 1024 : page ? 1500000 : 250000
  if (
    statusCode !== 200 ||
    (asset ? !/^(?:image\/(?:jpeg|png|gif|webp)|application\/pdf|text\/plain)$/.test(mime)
      : page
      ? !webPDF && mime !== 'text/html'
      : type === 'image'
        ? !/^image\/(jpeg|png|webp)$/.test(mime)
        : mime !== 'application/json') ||
    Number(headers['content-length']) > limit
  ) {
    response.destroy()
    throw Object.assign(Error('Unsupported response'), { statusCode })
  }
  const parts = []
  let size = 0
  for await (const part of response) {
    size += part.length
    if (size > limit) throw Error('Size')
    parts.push(part)
  }
  return { bytes: Buffer.concat(parts), url: u.href, mime }
}

export function previewLinks(html, page, name) {
  const document = parse(html)
  const titles = [],
    images = [],
    photos = []
  const stack = [document]
  let base = page
  while (stack.length) {
    const node = stack.pop()
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--)
      stack.push(node.childNodes[i])
    if (node.tagName === 'title' || node.tagName === 'h1')
      titles.push(node.childNodes.map((n) => n.value).join(''))
    if (!['meta', 'img', 'base'].includes(node.tagName)) continue
    const a = Object.fromEntries(node.attrs.map((x) => [x.name, x.value]))
    if (node.tagName === 'base' && a.href)
      try {
        base = new URL(a.href, page)
      } catch {}
    const key = (a.property || a.name || '').toLowerCase()
    if (['og:title', 'twitter:title', 'og:site_name'].includes(key))
      titles.push(a.content)
    if (
      [
        'og:image',
        'og:image:url',
        'og:image:secure_url',
        'twitter:image',
        'twitter:image:src',
      ].includes(key) &&
      a.content
    )
      images.push(a.content)
    if (
      node.tagName === 'img' &&
      a.src &&
      (cleanName(a.alt).includes(cleanName(name)) ||
        /bandfoto|press[-_]?photo|promo[-_]?pic|band[-_]?photo/i.test(a.src))
    )
      photos.push(a.src)
  }
  const artist = cleanName(name)
  const host = new URL(page).hostname.replace(/^www\./, '')
  if (
    !artist ||
    !(
      titles.some((t) => cleanName(t).includes(artist)) ||
      cleanName(host.split('.')[0]) === artist
    )
  )
    return []
  const links = new Set()
  for (const src of [...images, ...photos]) {
    try {
      const u = validURL(new URL(src, base))
      if (!skipImage.test(u.pathname)) links.add(u.href)
    } catch {}
  }
  return [...links].slice(0, 2)
}

export async function findCover(name, pages, read = download) {
  name = artistName(name)
  if (!name) return null
  const total = AbortSignal.timeout(32000)
  const fetchPart = (url, type) =>
    read(url, type, AbortSignal.any([total, AbortSignal.timeout(5500)]))
  async function picture(url, source, kind) {
    try {
      const { bytes, mime } = await fetchPart(url, 'image')
      const { image, width, height } = imageInfo(bytes)
      if (
        !image ||
        mime !== image ||
        width < 240 ||
        height < 180 ||
        width > height * 3.1 ||
        height > width * 2.2 ||
        width * height > 24000000
      )
        return
      return { bytes, source, kind }
    } catch {}
  }
  let catalogueName = name
  for (const page of pages.slice(0, 3)) {
    try {
      const { bytes, url } = await fetchPart(page, 'page')
      const html = bytes.toString('utf8')
      // A suffix such as "music" may be part of the domain only.
      // Require corroboration by the artist site's own title.
      const hint = artistHint({ website: page, name })
      const title = html
        .match(/<title\b[^>]*>\s*([^<]{1,140})<\/title>/i)?.[1]
        ?.trim()
      if (
        hint &&
        artistName(title) &&
        cleanName(title) === cleanName(hint) &&
        new URL(page).hostname.replace(/^www\./, '') ===
          new URL(url).hostname.replace(/^www\./, '')
      )
        catalogueName = title
      for (const src of previewLinks(html, url, catalogueName)) {
        const photo = await picture(src, page, 'website')
        if (photo) return photo
      }
    } catch {}
  }
  // An exact catalogue match can still be a namesake. Expose the source
  // and skip ambiguous IDs rather than choosing the most popular artist.
  let completed = false
  for (const type of ['artist', 'album']) {
    try {
      const result = await fetchPart(
        'https://api.deezer.com/search/' +
          type +
          '?limit=12&q=' +
          encodeURIComponent(catalogueName),
        'json',
      )
      const { data } = JSON.parse(result.bytes.toString('utf8'))
      if (!Array.isArray(data)) continue
      completed = true
      const artist = (r) => (type === 'artist' ? r : r.artist)
      const matches = data.filter(
        (r) => cleanName(artist(r)?.name) === cleanName(catalogueName),
      )
      if (new Set(matches.map((r) => artist(r).id)).size > 1) return null
      for (const r of matches.slice(0, 3)) {
        const url = type === 'artist' ? r.picture_big : r.cover_big
        if (
          !Number.isSafeInteger(r.id) ||
          !/^https:\/\/cdn-images\.dzcdn\.net\/images\/(?:artist|cover)\/[a-f0-9]{32}\//.test(
            url,
          )
        )
          continue
        const photo = await picture(
          url,
          'https://www.deezer.com/' + type + '/' + r.id,
          type,
        )
        if (photo) return photo
      }
    } catch {}
  }
  if (!completed) throw Error('No catalogue')
  return null
}

function candidates(b, artists, threads, job) {
  const name = artistName(b.name)
  const ids = new Set(
    artists
      .filter((a) => a.group === b.id && a.receivedId)
      .map((a) => a.receivedId),
  )
  const allowed = new Set()
  const rejected = new Set()
  for (const d of b.researchDecisions || []) {
    if (d.accepted)
      for (const link of d.links || []) allowed.add(publicURL(link))
    else rejected.add(d.source)
  }
  const pages = new Set()
  function add(raw) {
    const url = publicURL(raw)
    if (url && !rejected.has('web:' + url))
      pages.add(url.replace(/^http:/, 'https:'))
  }
  add(b.website)
  for (const url of allowed) add(url)
  const researched = job && job.identity_key === identity(b)
  if (researched)
    for (const hit of job.result || []) {
      if (hit.confirmed)
        add(hit.url)
    }
  let attached = false
  for (const t of threads) {
    const linked = t.group.some(
      (m) => m.id === b.sourceThread || ids.has(m.inbound),
    )
    for (const m of t.group) {
      if (m.sent || rejected.has('mail:' + m.id)) continue
      const direct = b.email && m.email.toLowerCase() === b.email.toLowerCase()
      if (
        !linked &&
        !(
          direct &&
          (b.manual || cleanName(m.subject).includes(cleanName(name)))
        )
      )
        continue
      if (m.photo != null) attached = true
      if (m.analysis?.type === 'spam') continue
      // Only public artist pages on recognized music platforms. Raw
      // remote images and unsubscribe/tracking links in mail are ignored.
      for (const link of m.links) {
        const url = publicURL(link.url)
        if (url && mediaSite.test(new URL(url).hostname)) add(url)
      }
    }
  }
  const urls = [...pages].slice(0, 3)
  return {
    name,
    pages: urls,
    attached,
    auto: !!(urls.length && (researched || b.webResearch || allowed.size)),
    fingerprint: digest(
      JSON.stringify([name, urls, ...[artistHint(b)].filter(Boolean)]),
    ),
  }
}

export function coverQueue({ db, letters, check, search = findCover }) {
  let working = false,
    again = false
  async function scan(id, action) {
    const {
      rows: [row],
    } = await db.query(
      "select state->'artists' as artists from bucko_workspace where id=1",
    )
    const artists = row.artists
    const bands = artists.filter(
      (b) =>
        !b.deleted && b.group === b.id && (id === undefined || b.id === id),
    )
    if (id !== undefined) check(bands.length === 1, 404)
    if (!bands.length) return
    const { threads, covers } = await letters.catalogue()
    const { rows: research } = await db.query(
      'select band,identity_key,result from artist_research',
    )
    const { rows: existing } = await db.query(
      'select band,name,status,fingerprint from web_covers',
    )
    for (const b of bands) {
      const prev = existing.find((r) => r.band === b.id)
      if (action === 'hide' || action === 'restore') {
        const changed = await db.query(
          "update web_covers set status=$3,updated=now() where band=$1 and name=$2 and bytes is not null and status in ('ready','hidden')",
          [b.id, b.name, action === 'hide' ? 'hidden' : 'ready'],
        )
        check(changed.rowCount, 409)
        letters.invalidate()
        continue
      }
      const c = candidates(
        b,
        artists,
        threads,
        research.find((j) => j.band === b.id),
      )
      if (
        id === undefined &&
        (!c.auto ||
          !c.name ||
          covers[b.id] ||
          c.attached ||
          (prev?.name === b.name &&
            (['hidden', 'ready', 'queued', 'running'].includes(prev.status) ||
              prev.fingerprint === c.fingerprint)))
      )
        continue
      check(c.name, 400)
      const queued = await db.query(
        "insert into web_covers(band,name,status,fingerprint) values($1,$2,'queued',$3) on conflict(band) do update set status='queued',name=excluded.name,fingerprint=excluded.fingerprint,updated=now(),source=null,bytes=null,kind=null where web_covers.name<>excluded.name or web_covers.status in ('empty','failed')",
        [b.id, b.name, c.fingerprint],
      )
      if (queued.rowCount) letters.invalidate()
    }
  }
  async function work() {
    if (working) {
      again = true
      return
    }
    working = true
    try {
      do {
        again = false
        const {
          rows: [job],
        } = await db.query(
          "update web_covers set status='running' where band=(select band from web_covers where status='queued' order by updated limit 1 for update skip locked) returning band,name,fingerprint",
        )
        if (!job) break
        again = true
        const { band: id, name, fingerprint } = job
        let photo = null,
          status = 'failed'
        try {
          const {
            rows: [w],
          } = await db.query(
            "select state->'artists' as artists from bucko_workspace where id=1",
          )
          const b = w.artists[id]
          const {
            rows: [r],
          } = await db.query(
            'select identity_key,result from artist_research where band=$1',
            [id],
          )
          if (b && !b.deleted && b.name === name) {
            const c = candidates(
              b,
              w.artists,
              (await letters.catalogue()).threads,
              r,
            )
            photo = await search(c.name, c.pages)
            status = photo ? 'ready' : 'empty'
          }
        } catch {}
        await db.query(
          "update web_covers set status=$4,bytes=$5,source=$6,kind=$7,updated=now() where band=$1 and name=$2 and fingerprint=$3 and status='running'",
          [
            id,
            name,
            fingerprint,
            status,
            photo?.bytes,
            photo?.source,
            photo?.kind,
          ],
        )
        letters.invalidate()
      } while (again)
    } catch {
      again = false
      console.error('Cover queue unavailable')
    } finally {
      working = false
      if (again) setImmediate(work)
    }
  }
  async function refresh() {
    try {
      await scan()
      await work()
    } catch {
      console.error('Cover scan unavailable')
    }
  }
  async function route(id, body, reply) {
    check(['search', 'hide', 'restore'].includes(body.action))
    await scan(id, body.action)
    void work()
    return reply(200, { ok: true })
  }
  return { refresh, route }
}

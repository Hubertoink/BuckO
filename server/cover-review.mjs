import { parse } from 'parse5'
import { siteTarget } from './artist-pages.mjs'
import { download } from './web-covers.mjs'
import {
  chooseMaterialCover,
  selectPhoto,
  withResizer,
} from './material-photos.mjs'
import { imageInfo } from './media.mjs'
import { digest } from './organize.mjs'

const domain = (u) => u.hostname.replace(/^www\./, '')
const compact = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]/g, '')
const gallery =
  /\/(?:gallery|galerie|photos?|fotos?|press|presse|epk|media|bilder)(?:[\/-]|$)/i
const permitted = (c) =>
  c.autoAI &&
  c.artistAuto !== false &&
  c.key &&
  c.epk?.sort !== false &&
  c.epk?.cover !== false

export function photoPages(artist, checks) {
  const links = checks
    .flatMap((r) => r.links)
    .filter((l) => l.confirmed)
    .map((l) => siteTarget(l.url))
    .filter(Boolean)
  const rejected = new Set(
    (artist.researchDecisions || [])
      .filter((d) => !d.accepted)
      .map((d) => d.source),
  )
  const allowed = (u) =>
    !rejected.has('web:' + u.href) &&
    !/(^|\.)(?:bandcamp|spotify|youtube|soundcloud|instagram|facebook|tiktok|backstagepro|bandsintown)\.[a-z]+$|^(?:linktr\.ee|youtu\.be)$/i.test(
      domain(u),
    )
  const own = siteTarget(artist.website)
  const name = compact(artist.name)
  const home =
    own && allowed(own)
      ? own
      : links.find(
          (u) =>
            u.pathname === '/' &&
            allowed(u) &&
            ((name.length >= 4 &&
              compact(domain(u).split('.')[0]).includes(name)) ||
              domain(u) === artist.email?.toLowerCase().split('@')[1]),
        )
  if (!home) return []
  return [
    ...new Set([
      ...links
        .filter(
          (u) =>
            allowed(u) &&
            domain(u) === domain(home) &&
            gallery.test(u.pathname),
        )
        .map((u) => u.href),
      home.href,
    ]),
  ].slice(0, 3)
}

// Public static photos only. No scripts, cloud shares, downloads of archives or videos.
export function galleryImages(html, page) {
  const files = new Set()
  const stack = [parse(html)]
  const host = domain(new URL(page))
  while (stack.length && files.size < 12) {
    const node = stack.pop()
    if (node.tagName === 'img' || node.tagName === 'a') {
      const a = Object.fromEntries(node.attrs.map((x) => [x.name, x.value]))
      const raw = node.tagName === 'img' ? a['data-src'] || a.src : a.href
      if (!raw) continue
      try {
        const u = new URL(raw, page)
        if (
          u.hostname === 'images.squarespace-cdn.com' &&
          /^\?format=\d+w$/.test(u.search)
        )
          u.search = ''
        if (
          !siteTarget(u.href) ||
          !(
            domain(u) === host || u.hostname === 'images.squarespace-cdn.com'
          ) ||
          !/\.(?:png|webp|jpe?g)$/i.test(u.pathname) ||
          /favicon|logo|icon|poster|flyer|sponsor|pixel|tracking/i.test(
            u.pathname + ' ' + (a.alt || ''),
          )
        )
          continue
        files.add(u.href)
      } catch {}
    }
    for (const child of node.childNodes || []) stack.push(child)
  }
  return [...files]
}

export async function reviewPublicPhotos(
  artist,
  pages,
  c,
  valid,
  { read = download, resize = withResizer, request = fetch } = {},
) {
  const targets = new Map()
  const deadline = AbortSignal.timeout(45000)
  const load = (u, type) =>
    read(u, type, AbortSignal.any([deadline, AbortSignal.timeout(7500)]))
  for (const page of pages) {
    if (!(await valid())) return
    try {
      const data = await load(page, 'artist-page')
      if (data.mime !== 'text/html') continue
      for (const src of galleryImages(data.bytes.toString('utf8'), data.url))
        if (!targets.has(src)) targets.set(src, page)
    } catch {}
  }
  const photos = []
  let total = 0
  for (const [url, source] of [...targets].slice(0, 12)) {
    if (
      photos.length >= 8 ||
      deadline.aborted ||
      total >= 32 * 1024 * 1024 ||
      !(await valid())
    )
      break
    try {
      const { bytes, mime } = await load(url, 'epk-file')
      total += bytes.length
      const { image, width, height } = imageInfo(bytes)
      if (
        !image ||
        mime !== image ||
        width < 480 ||
        height < 240 ||
        width * height > 32000000 ||
        bytes.length > 12 * 1024 * 1024
      )
        continue
      photos.push({ width, height, bytes, source })
    } catch {}
  }
  if (!photos.length) return
  const candidates = await resize(async (make) => {
    const ready = []
    for (const p of photos) {
      try {
        ready.push({ ...p, thumbnail: await make(p.bytes) })
      } catch {}
    }
    return ready
  })
  if (!candidates.length || !(await valid())) return
  const pick = await selectPhoto(c, artist.name, candidates, request)
  if (!pick || !(await valid())) return
  return {
    bytes: await resize((make) => make(pick.bytes, 1600)),
    source: pick.source,
  }
}

export function coverReview({
  query,
  letters,
  config,
  runInteractive,
  profiles,
}) {
  let active = false
  return async () => {
    if (active) return
    active = true
    try {
      const c = await config()
      if (!permitted(c)) return
      const { rows } =
        await query(`select ac.band,ac.updated,w.state->'artists'->ac.band as artist,
        wc.status,wc.kind,exists(select 1 from band_materials f where f.band=ac.band and category='photo' and mime like 'image/%') as material
        from artist_checks ac cross join bucko_workspace w left join web_covers wc on wc.band=ac.band
        where w.id=1 and ac.scope='mail' and not ac.failed and ac.result is not null
        and (ac.cover_checked is null or ac.cover_checked<ac.updated)
        and not exists(select 1 from covers c where c.band=ac.band)
        order by material desc,ac.band`)
      if (!rows.length) return
      const checks = await profiles.read()
      for (const { band, artist, material, status, kind } of rows) {
        if (
          !artist ||
          artist.deleted ||
          artist.group !== band ||
          artist.approvedCover ||
          !checks[band]
        )
          continue
        if (
          ['running', 'queued'].includes(status) ||
          profiles.activity()[band]?.state === 'running'
        )
          continue
        if (!permitted(await config())) break
        const { rowCount } = await query(
          "update artist_checks set cover_checked=now() where band=$1 and scope='mail' and (cover_checked is null or cover_checked<updated) and result->>'checkedAt'=$2",
          [band, checks[band].find((r) => r.scope === 'mail')?.checkedAt],
        )
        if (!rowCount) continue
        try {
          if (material) {
            await runInteractive(() =>
              chooseMaterialCover({ band, artist, query, config, letters }),
            )
            continue
          }
          if (status === 'hidden' || kind === 'press' || !c.assistance?.sites)
            continue
          const pages = photoPages(artist, checks[band])
          if (!pages.length) continue
          const valid = async () => {
            const now = await config()
            return permitted(now) && now.assistance?.sites && now.key === c.key
          }
          const picked = await runInteractive(() =>
            reviewPublicPhotos(artist, pages, c, valid),
          )
          if (!picked || !(await valid())) continue
          const result = await query(
            `insert into web_covers(band,name,status,kind,source,bytes,fingerprint)
            select $1::integer,$2,'ready','press',$3,$4,$5 from bucko_workspace w
            where w.id=1 and w.state->'artists'->$1::int->>'name'=$2
            and coalesce(w.state->'artists'->$1::int->>'approvedCover','')=''
            and coalesce(w.state->'artists'->$1::int->>'deleted','false')='false'
            and not exists(select 1 from covers where band=$1)
            on conflict(band) do update set name=$2,status='ready',kind='press',source=$3,bytes=$4,fingerprint=$5,updated=now()
            where web_covers.status not in ('hidden','queued','running')`,
            [
              band,
              artist.name,
              picked.source,
              picked.bytes,
              digest(JSON.stringify(pages)),
            ],
          )
          if (result.rowCount) letters.invalidate()
        } catch {
          console.warn('Cover review unavailable', band)
        }
      }
    } finally {
      active = false
    }
  }
}

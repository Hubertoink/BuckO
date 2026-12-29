import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { collapsePreviewLinks, type Run } from './mailPreviewLinks'
import { AttachmentDownload } from './AttachmentDownload'
import { MailLayout } from './MailLayout'
import { ConnectionButton } from './ThreadLink'
import { create } from 'zustand'
import { Dialog, Popover } from '@mui/material'
import {
  ArrowUpRight,
  CalendarCheck,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Expand,
  MailOpen,
  FileText,
  Globe,
  Images,
  Paperclip,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import {
  FaApple,
  FaBandcamp,
  FaDeezer,
  FaDropbox,
  FaFacebook,
  FaGoogleDrive,
  FaInstagram,
  FaLink,
  FaSoundcloud,
  FaSpotify,
  FaTiktok,
  FaVimeo,
  FaYoutube,
} from 'react-icons/fa6'
import { api, useServer, flushWorkspace } from './Workspace'
import { emptyDraft, useDB, kinds, pretty, type Band, type Draft } from './data'
import {
  Proposal,
  DismissedProposals,
  calendarArtist,
  matchArtist,
  type Hint,
} from './Bands'
import { live } from './mode'
import './correspondence.css'

type Attachment = {
  name: string
  hash?: string
  part: number
  size: number
  image?: string
  width?: number
  height?: number
}
type RuleHit = { id: string; tag: string; quote: string }
type Letter = {
  preview?: string
  answeredBy?: number
  ruleHits?: RuleHit[]
  id: number
  inbound?: number
  sent: boolean
  stamp: string
  sender: string
  email: string
  to: string
  recipientName: string
  toList?: string[]
  ccList?: string[]
  ccNames?: Record<string, string>
  otherRecipients?: string[]
  subject: string
  files: Attachment[]
  photo?: number
  links: Run[]
  limited?: boolean
}
type Evidence = { id: number; quote: string }
export type Thread = {
  connections?: { source: number; target: number }[]
  folder?: number
  owner?: number
  manual?: boolean
  tag?: string
  trashed?: boolean
  id: number
  hint?: Hint
  dismissals?: { source: number; date: string; reason: string }[]
  mailDates?: string[]
  messages: Letter[]
  verdict?: {
    local?: boolean
    status: string
    date?: string
    profile?: Evidence & { band: string }
    venue?: Evidence
    external?: Evidence
  }
}
export type CustomFolder = { id: number; name: string; parent: number }
type IndexedLetter = { message: Letter; thread: Thread }
export type ArtistCheck = {
  pages?:string[]
  proof?:string[]
  checkedAt?:string
  warnings?:string[]
  failed?:boolean
  question?:string
  excluded?: string[]
  scope: 'mail' | 'material'
  city: string
  genres: string[]
  lineup: string
  summary?: string
  links: {
    url: string
    source: number | string
    page?:string
    kit?:boolean
    video: boolean
    title: string
    confirmed: boolean
  }[]
}
type Catalogue = {
  artistChecks?: Record<number, ArtistCheck[]>
  loaded?: boolean
  folders: CustomFolder[]
  rules: Record<string, number>
  trash: Thread[]
  deleted: Set<number>
  threads: Thread[]
  covers: Record<number, number>
  webCovers: Record<
    number,
    {
      name: string
      status: 'queued' | 'running' | 'ready' | 'hidden' | 'empty' | 'failed'
      kind?: 'artist' | 'album' | 'website' | 'press'
      source?: string
      updated: number
    }
  >
  inbox: Map<number, Thread>
  byLetter: Map<number, IndexedLetter>
  bySender: Map<string, IndexedLetter[]>
}
export const useLetters = create<Catalogue>(() => ({
  rules: { done: 5 },
  folders: [],
  threads: [],
  trash: [],
  deleted: new Set(),
  covers: {},
  webCovers: {},
  inbox: new Map(),
  byLetter: new Map(),
  bySender: new Map(),
}))
// Review items and accepted mail live in separate stores. The list and
// badge both group their unread flags by the same conversation key.
export function useUnread() {
  const { inbox, deleted } = useLetters()
  const ids = useServer((s) => s.config?.unreadIds)
  const artists = useDB((s) => s.artists)
  return useMemo(() => {
    const key = (id: number) => inbox.get(id)?.id ?? -id
    const threads = new Set<number>()
    const primary = new Set<number>()
    const primaryIds = new Set<number>()
    function add(id: number, folder = 0) {
      if (deleted.has(id)) return
      threads.add(key(id))
      if (!(inbox.get(id)?.folder ?? folder)) {
        primary.add(key(id))
        primaryIds.add(id)
      }
    }
    for (const id of ids || []) add(id)
    let standalone = 0
    for (const b of artists)
      if (b.unread) {
        if (b.receivedId) add(b.receivedId, b.folder)
        else if (!b.folder) standalone++
      }
    return {
      primaryIds,
      count: primary.size + standalone,
      has: (x: { receivedId?: number; unread: boolean }) =>
        x.receivedId && ids ? threads.has(key(x.receivedId)) : x.unread,
    }
  }, [inbox, deleted, ids, artists])
}
let sequence = 0
export async function loadLetters() {
  const req = ++sequence
  const data: Catalogue = await api('letters')
  if (req !== sequence) return
  const trash = data.threads.filter((t) => t.trashed)
  const deleted = new Set(
    trash.flatMap((t) => t.messages.map((m) => m.inbound || 0)).filter(Boolean),
  )
  data.threads = data.threads.filter((t) => !t.trashed)
  const inbox = new Map<number, Thread>()
  // Profiles, covers and the date sort share these lookups across all artists.
  const byLetter = new Map<number, IndexedLetter>()
  const bySender = new Map<string, IndexedLetter[]>()
  for (const thread of data.threads)
    for (const message of thread.messages) {
      if (message.inbound) inbox.set(message.inbound, thread)
      const entry = { message, thread }
      byLetter.set(message.id, entry)
      if (message.sent || !message.email) continue
      const email = message.email.trim().toLowerCase()
      if (!bySender.has(email)) bySender.set(email, [])
      bySender.get(email)!.push(entry)
    }
  useLetters.setState({
    ...data,
    inbox,
    byLetter,
    bySender,
    trash,
    deleted,
    loaded: true,
  })
}
export function useLibrary() {
  const edition = useServer((s) => s.config?.edition)
  useEffect(() => {
    if (!live || !edition) return
    let active = true,
      retry = 0
    function attempt() {
      loadLetters().catch(() => {
        if (active) retry = window.setTimeout(attempt, 5000)
      })
    }
    attempt()
    return () => {
      active = false
      clearTimeout(retry)
    }
  }, [edition])
}
export const fileURL = (id: number, part: number, preview = false) =>
  '/api/files/' + id + '/' + part + (preview ? '/preview' : '')
const time = (s: string) =>
  new Date(s).toLocaleString('de-DE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
const size = (n: number) =>
  n < 1024
    ? n + ' B'
    : n < 1048576
      ? Math.ceil(n / 1024) + ' KB'
      : (n / 1048576).toFixed(1) + ' MB'
const services: [string[], string, typeof FaSpotify, string][] = [
  [
    ['spotify.com', 'spotify.link', 'spotify.app.link', 'spoti.fi'],
    'Spotify',
    FaSpotify,
    '#1ed760',
  ],
  [['instagram.com', 'instagr.am'], 'Instagram', FaInstagram, '#ff679f'],
  [['linktr.ee'], 'Linktree', FaLink, '#9bdc91'],
  [
    ['youtu.be', 'youtube.com', 'youtube-nocookie.com'],
    'YouTube',
    FaYoutube,
    '#ff484c',
  ],
  [
    ['soundcloud.com', 'on.soundcloud.com'],
    'SoundCloud',
    FaSoundcloud,
    '#ff8549',
  ],
  [['bandcamp.com'], 'Bandcamp', FaBandcamp, '#64c8dc'],
  [['music.apple.com'], 'Apple Music', FaApple, '#ff6c86'],
  [['deezer.com'], 'Deezer', FaDeezer, '#c89aff'],
  [['facebook.com', 'fb.me'], 'Facebook', FaFacebook, '#659cff'],
  [['tiktok.com'], 'TikTok', FaTiktok, '#78efef'],
  [['vimeo.com'], 'Vimeo', FaVimeo, '#56caff'],
  [['dropbox.com'], 'Dropbox', FaDropbox, '#76a3ff'],
  [['drive.google.com'], 'Google Drive', FaGoogleDrive, '#ffcf60'],
]
export function site(url?: string) {
  if (!url) return
  try {
    const u = new URL(url)
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
      return
    const host = u.hostname.replace(/^www\./, '')
    const brand = services.find(([hosts]) =>
      hosts.some((h) => host === h || host.endsWith('.' + h)),
    )
    return { host, brand }
  } catch {
    return
  }
}
// Compare targets across mail, uploaded PDFs and manually added links.
// Retain paths, media IDs and fragments (including private EPK keys).
export function artistLinkKey(url: string) {
  const dest = new URL(url)
  for (const key of [...dest.searchParams.keys()])
    if (/^utm_|^si$|^fbclid$|^igsh/i.test(key)) dest.searchParams.delete(key)
  const host = dest.host.replace(/^www\./, '')
  if (host === 'instagram.com') dest.searchParams.delete('hl')
  if (host === 'open.spotify.com') {
    const target = dest.pathname.match(
      /^\/(?:intl-[\w-]+\/)?(artist|album|track|playlist|show|episode)\/([a-zA-Z0-9]+)\/?$/,
    )
    if (target) return host + '/' + target[1] + '/' + target[2]
  }
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be'
  ) {
    const id =
      host === 'youtu.be'
        ? dest.pathname.split('/')[1]
        : dest.pathname === '/watch'
          ? dest.searchParams.get('v')
          : undefined
    if (id) return 'youtube.com/watch?v=' + id
  }
  let path = dest.pathname.replace(/\/$/, '')
  if (host === 'instagram.com' && /^\/[\w.]+$/.test(path))
    path = path.toLowerCase()
  return host + path + dest.search + dest.hash
}

export function SmartLink({
  item,
  compact = false,
}: {
  item: Run
  compact?: boolean
}) {
  const service = site(item.url)
  if (!service) return <>{item.text}</>
  const { host, brand } = service
  const Glyph = brand?.[2] || Globe
  const label = item.text.trim()
  const title = compact
    ? brand?.[1] || host
    : !label || /^https?:|^www\./i.test(label)
      ? brand?.[1] || host + new URL(item.url!).pathname
      : label
  return (
    <a
      className="smartLink"
      target="_blank"
      rel="noopener noreferrer"
      href={item.url}
      title={item.url}
    >
      <Glyph aria-hidden style={{ color: brand?.[3] || '#c7b6fc' }} />
      <span>{title}</span>
      {compact && <ArrowUpRight />}
    </a>
  )
}
export function bandLetters(b: Band, artists: Band[], catalogue: Catalogue) {
  const threads = new Set<Thread>()
  for (const x of artists) {
    if (x.group !== b.group || !x.receivedId) continue
    const thread = catalogue.inbox.get(x.receivedId)
    if (thread) threads.add(thread)
  }
  const source = b.sourceThread && catalogue.byLetter.get(b.sourceThread)
  if (source) threads.add(source.thread)
  const email = artists[b.group]?.email.toLowerCase()
  if (email && matchArtist(artists, email)?.group === b.group) {
    const name = b.name.toLowerCase()
    for (const { message, thread } of catalogue.bySender.get(email) ?? [])
      if (b.manual || message.subject.toLowerCase().includes(name))
        threads.add(thread)
  }
  const reviews = new Map(
    b.researchDecisions?.map((f) => [f.source, f.accepted]),
  )
  const selected = new Set([...threads].flatMap((t) => t.messages))
  for (const [key, accepted] of reviews) {
    if (!accepted || !key.startsWith('mail:')) continue
    const entry = catalogue.byLetter.get(Number(key.slice(5)))
    if (entry) selected.add(entry.message)
  }
  return [...selected]
    .filter((m) => !m.sent && reviews.get('mail:' + m.id) !== false)
    .sort((a, c) => c.stamp.localeCompare(a.stamp) || c.id - a.id)
}
export function replyTarget(
  cat: Catalogue,
  email: string,
  inbound?: number,
  profile?: Band,
) {
  const thread = inbound ? cat.inbox.get(inbound) : undefined
  const messages = profile
    ? bandLetters(profile, useDB.getState().artists, cat)
    : [...(thread?.messages ?? [])].reverse()
  return messages.find(
    (m) =>
      !m.sent &&
      m.inbound &&
      m.email.trim().toLowerCase() === email.trim().toLowerCase(),
  )
}
export function forwardDraft(
  message: { subject: string; sender: string; body: string },
  band = -1,
  forwardOf?: number,
): Draft {
  return {
    ...emptyDraft(band),
    forwardOf,
    subject: 'Fwd: ' + message.subject,
    body:
      '\n\n— Weitergeleitete Nachricht von ' +
      message.sender +
      ' —\n' +
      message.body,
  }
}
// Pin both sides by ID. Quoted text must never end up in the draft body.
export function replyDraft(
  source: { email: string; subject: string },
  inbound?: number,
  band?: Band,
  profile = false,
): Draft {
  const latest = replyTarget(
    useLetters.getState(),
    source.email,
    inbound,
    profile ? band : undefined,
  )
  return {
    ...emptyDraft(band?.id),
    replySentId: latest?.answeredBy,
    to: source.email,
    subject:
      'Re: ' +
      (latest?.subject || source.subject).replace(
        /^(?:(?:re|aw|sv):\s*)+/i,
        '',
      ),
    replyTo: latest?.inbound ?? inbound,
  }
}
export function useCover(id: number) {
  const artists = useDB((s) => s.artists)
  const cat = useLetters()
  const b = artists[id]
  if (!live || !b) return
  if (cat.covers[b.group])
    return (
      '/api/covers/' + b.group + '?v=' + encodeURIComponent(cat.covers[b.group])
    )
  const found = cat.webCovers?.[b.group]
  if (found?.kind === 'press' && found.status === 'ready' && found.name === b.name && found.source &&
      !b.researchDecisions?.some(d=>!d.accepted && d.source==='web:'+found.source))
    return '/api/covers/' + b.group + '/web?v=' + found.updated
  const ms = bandLetters(b, artists, cat)
  const m =
    ms.find((x) => x.inbound === b.receivedId && x.photo != null) ||
    ms.find((x) => x.photo != null)
  if (m && m.photo != null) return fileURL(m.id, m.photo, true)
  if (
    found?.status === 'ready' &&
    found.name === b.name &&
    found.source &&
    (b.approvedCover === found.source ||
      (found.kind === 'website' &&
        (b.website === found.source ||
          b.researchDecisions?.some(
            (d) => d.accepted && d.links.includes(found.source!),
          ))))
  )
    return '/api/covers/' + b.group + '/web?v=' + found.updated
}
export function uniqueTags(messages: Letter[]) {
  return [
    ...new Map(
      messages.flatMap((m) =>
        (m.ruleHits || []).map((h) => [h.tag, h] as const),
      ),
    ).values(),
  ]
}
function RuleTags({ hits }: { hits: RuleHit[] }) {
  return hits.length ? (
    <div className="ruleTags">
      {hits.map((h) => (
        <details key={h.tag}>
          <summary>
            <Sparkles />
            {h.tag}
          </summary>
          <p>Beleg · „{h.quote}“</p>
        </details>
      ))}
    </div>
  ) : null
}
export function BandRuleTags({ band }: { band: Band }) {
  const artists = useDB((s) => s.artists)
  const cat = useLetters()
  const hits = uniqueTags(bandLetters(band, artists, cat))
  return <RuleTags hits={hits} />
}
function CheckRules({ mail }: { mail: Letter }) {
  const configured = useServer(
    (s) => s.config?.configured && s.config.promptRules?.some((r) => r.enabled),
  )
  const [busy, wait] = useState(false)
  const [message, set] = useState('')
  if (!configured || !mail.inbound || mail.sent) return null
  return (
    <div className="checkRules">
      <button
        type="button"
        disabled={busy}
        title="Betreff und Mailtext an OpenAI senden. Es können API-Kosten entstehen."
        onClick={async () => {
          wait(true)
          try {
            const result = await api('apply-prompts', { id: mail.inbound })
            await loadLetters()
            set(
              result.count
                ? 'Tags aktualisiert'
                : 'Keine passende Regel erkannt',
            )
          } catch {
            set('Prüfung fehlgeschlagen. Bitte später erneut versuchen.')
          } finally {
            wait(false)
          }
        }}
      >
        <Sparkles />
        {busy ? 'Regeln werden geprüft …' : 'KI-Regeln prüfen · OpenAI'}
      </button>
      <small role="status">{message}</small>
    </div>
  )
}
function videoKind(url: string) {
  const service = site(url)
  if (!service?.brand) return
  const path = new URL(url).pathname
  switch (service.brand[1]) {
    case 'YouTube':
      if (/^\/(shorts|clip)\//.test(path)) return 'clip'
      if (
        service.host === 'youtu.be'
          ? /^\/[\w-]+/.test(path)
          : /^\/(watch|live|embed)(\/|$)/.test(path)
      )
        return 'youtube'
      break
    case 'Instagram':
      if (/^\/(?:[\w.]+\/)?reels?\/[\w-]+/.test(path)) return 'reel'
      if (/^\/tv\//.test(path)) return 'video'
      break
    case 'TikTok':
      if (/\/video\/|^\/t\//.test(path) || /^(vm|vt)\./.test(service.host))
        return 'clip'
      break
    case 'Vimeo':
      if (/\/\d+(?:\/|$)/.test(path)) return 'video'
  }
}
export function videoLink(url: string) {
  return !!videoKind(url)
}

// Keep every link available. Use the source caption and URL format as hints,
// never infer a verified runtime from a YouTube watch URL.
export function BandVideos({
  urls,
  findings,
}: {
  urls: string[]
  findings: ArtistCheck['links']
}) {
  if (!urls.length) return null
  const titles = new Map(
    findings
      .filter((l) => l.confirmed && l.title)
      .map((l) => [artistLinkKey(l.url), l.title]),
  )
  const videos = urls.map((url) => {
    const kind = videoKind(url)
    const title = titles.get(artistLinkKey(url))?.trim() || ''
    const short =
      kind === 'clip' ||
      kind === 'reel' ||
      /\b(teaser|trailer|snippet|ausschnitt|shorts?|reel)\b/i.test(title)
    const featured =
      /\b(live|single|musikvideo|music video|official video|full song|ganzer song|kompletter song)\b/i.test(
        title,
      )
    const rank = (featured ? 2 : 0) + (kind === 'youtube' ? 1 : 0)
    return { url, title, kind, short, rank }
  })
  const primary = videos.filter((v) => !v.short).sort((a, b) => b.rank - a.rank)
  const clips = videos.filter((v) => v.short)
  const extra = primary.slice(2)
  const reelsOnly = clips.every((v) => v.kind === 'reel')
  const render = ({ url, title, kind }: (typeof videos)[number], i: number) => {
    const platform = kind === 'reel' ? 'Reel' : site(url)?.brand?.[1] || 'Video'
    return (
      <SmartLink
        key={url}
        item={{ url, text: title || platform + ' · ' + (i + 1) }}
      />
    )
  }
  function group(items: typeof videos, label: string, offset = 0) {
    if (!items.length) return null
    return (
      <details>
        <summary>
          <ChevronDown aria-hidden />
          {items.length} {label}
        </summary>
        <div className="videoRow">
          {items.map((v, i) => render(v, i + offset))}
        </div>
      </details>
    )
  }
  return (
    <div className="artistVideos">
      <strong>Videos</strong>
      {!!primary.length && (
        <div className="videoRow">{primary.slice(0, 2).map(render)}</div>
      )}
      {group(
        extra,
        extra.length === 1 ? 'weiteres Video' : 'weitere Videos',
        2,
      )}
      {group(
        clips,
        reelsOnly
          ? clips.length === 1
            ? 'Instagram-Reel'
            : 'Instagram-Reels'
          : clips.length === 1
            ? 'Kurzvideo'
            : 'Kurzvideos',
      )}
    </div>
  )
}
export function excludedLinks(checks: ArtistCheck[] = []) {
  const blocked = new Set(
    checks.flatMap((c) => c.excluded || []).map(artistLinkKey),
  )
  const candidates = checks.flatMap((c) => c.links)
  const confirmed = new Set(
    candidates.filter((l) => l.confirmed).map((l) => artistLinkKey(l.url)),
  )
  for (const item of candidates) {
    const key = artistLinkKey(item.url)
    if (!confirmed.has(key)) blocked.add(key)
  }
  return blocked
}
// Preserve the original destinations in mail and research. A Bandcamp
// artist's catalogue is represented by one link per subdomain in profiles.
export function profileTarget(raw: string) {
  const u = new URL(raw)
  if (/^(?!www\.|daily\.|discover\.|blog\.|support\.)[\w-]+\.bandcamp\.com$/i.test(u.hostname)
    && /^\/(?:album|track|music|releases|merch|community|video)(?:\/|$)/i.test(u.pathname))
    return 'https://' + u.hostname + '/'
  return raw
}
export function bandLinks(b: Band, artists: Band[], cat: Catalogue) {
  const links = new Map<string, Run>()
  for (const url of b.profileLinks ?? []) {
    if (site(url)) links.set(url, { url, text: url })
  }
  const blocked = new Set<string>()
  for (const decision of b.researchDecisions || []) {
    if (!decision.accepted) {
      if (decision.source.startsWith('web:'))
        blocked.add(decision.source.slice(4))
      continue
    }
    for (const url of decision.links)
      if (site(url)) links.set(url, { text: url, url })
  }
  const researched = links.size > 0
  const reviewed = new Set(b.researchDecisions?.map((d) => d.source))
  const excluded = excludedLinks(cat.artistChecks?.[b.group])
  for (const url of blocked) if (site(url)) excluded.add(artistLinkKey(url))
  for (const candidate of (cat.artistChecks?.[b.group] || []).flatMap(
    (f) => f.links,
  )) {
    const key = artistLinkKey(candidate.url)
    if (reviewed.has('web:' + candidate.url)) continue
    if (candidate.confirmed && !excluded.has(key))
      links.set(candidate.url, {
        url: candidate.url,
        text: candidate.title || candidate.url,
      })
  }
  const correspondents = new Set(
    artists
      .filter((x) => x.group === b.group)
      .flatMap((x) => [x.email, x.originalEmail || ''])
      .filter(Boolean)
      .map((x) => x.trim().toLowerCase()),
  )
  for (const m of bandLetters(b, artists, cat)) {
    if (
      correspondents.size &&
      !correspondents.has(m.email.trim().toLowerCase())
    )
      continue
    for (const item of m.links) {
      if (
        !item.url ||
        !site(item.url) ||
        /unsubscribe|abmelden|datenschutz|privacy|impressum|opt.out|abbestellen/i.test(
          item.text + ' ' + item.url,
        )
      )
        continue
      const dest = new URL(item.url)
      // A generic website needs a connection to this artist, not just a mention.
      const norm = (s: string) =>
        s
          .toLowerCase()
          .normalize('NFKD')
          .replace(/[^\p{L}\d]/gu, '')
      const name = norm(b.name)
      const domain = dest.hostname.replace(/^www\./, '')
      const related =
        name.length >= 3 &&
        [domain.split('.').slice(0, -1).join(''), item.text].some((s) =>
          norm(s).includes(name),
        )
      if (
        !related &&
        !site(item.url)?.brand &&
        !/^(?:(?:our|unsere|official|offizielle)\s+)?(?:website|homepage|press\s*kit|epk|bandseite|bandwebsite|musikvideo|music video)$/i.test(
          item.text.trim(),
        )
      )
        continue
      for (const k of [...dest.searchParams.keys()])
        if (/^utm_|^si$|^fbclid$|^igsh/i.test(k)) dest.searchParams.delete(k)
      if (!excluded.has(artistLinkKey(dest.href)) && !links.has(dest.href))
        links.set(dest.href, item)
    }
  }
  const seen = new Set<string>()
  for (const url of links.keys()) {
    const key = artistLinkKey(url)
    if (seen.has(key)) links.delete(url)
    else seen.add(key)
  }
  const profiles = new Map<string, Run>()
  for (const [raw,item] of links) {
    const url = profileTarget(raw)
    if (url !== raw && excluded.has(artistLinkKey(url))) continue
    if (!profiles.has(url)) profiles.set(url, { ...item, url })
  }
  return { links: profiles, researched }
}
export function BandLinks({ b }: { b: Band }) {
  const artists = useDB((s) => s.artists)
  const cat = useLetters()
  const { links, researched } = bandLinks(b, artists, cat)
  if (!links.size) return null
  return (
    <section className="bandLinks">
      <h3>{researched ? 'Bandlinks' : 'Links aus Mails'}</h3>
      {[...links.values()]
        .filter((item) => !videoLink(item.url!))
        .map((item) => (
          <SmartLink key={item.url} item={item} compact />
        ))}
      <BandVideos
        key={b.group}
        urls={[...links.keys()].filter(videoLink)}
        findings={(cat.artistChecks?.[b.group] || []).flatMap((f) => f.links)}
      />
    </section>
  )
}
export function WebCover({ b }: { b: Band }) {
  const patch = useDB((s) => s.patch)
  const found = useLetters((s) => s.webCovers?.[b.group])
  const cover = useCover(b.id)
  const [busy, wait] = useState(false),
    [error, note] = useState('')
  if (cover && !cover.includes('/web?')) return null
  const p = found?.name === b.name ? found : undefined
  const active = p?.status === 'ready'
  const hidden = p?.status === 'hidden'
  const loading = busy || p?.status === 'queued' || p?.status === 'running'
  async function change(action: string) {
    wait(true)
    note('')
    try {
      await flushWorkspace()
      await api('web-covers/' + b.group, { action })
      await loadLetters()
    } catch {
      note('Cover konnte nicht aktualisiert werden.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="webCover" role="status">
      {loading ? (
        <span>Suche nach einem Cover …</span>
      ) : active && p.source ? (
        <>
          {!cover && (
            <details className="coverReview">
              <summary>Zuordnung unsicher · Bild prüfen</summary>
              <img
                src={'/api/covers/' + b.group + '/web?v=' + p.updated}
                alt="Unbestätigter Bildvorschlag"
              />
              <button
                onClick={() =>
                  patch(b.id, { approvedCover: p.source }, 'Webbild zugeordnet')
                }
              >
                Als Bandbild verwenden
              </button>
            </details>
          )}
          <a
            href={p.source}
            rel="noreferrer noopener"
            target="_blank"
            title={p.source}
          >
            <Globe />
            {p.kind === 'album'
              ? 'Albumcover'
              : p.kind === 'artist'
                ? 'Künstlerbild'
                : 'Webcover'}{' '}
            · {new URL(p.source).hostname.replace(/^www\./, '')}
            <ArrowUpRight />
          </a>
          <button onClick={() => change('hide')}>Ausblenden</button>
        </>
      ) : hidden ? (
        <button onClick={() => change('restore')}>
          <RotateCcw />
          Webcover wieder anzeigen
        </button>
      ) : (
        <>
          <button
            onClick={() => change('search')}
            title="Bandseiten und Deezer nach einem Bild durchsuchen"
          >
            <Globe />
            {p ? 'Cover erneut suchen' : 'Cover im Web suchen'}
          </button>
          {p && (
            <small>
              {p.status === 'failed'
                ? 'Bildsuche nicht erreichbar.'
                : 'Kein passendes Bild gefunden.'}
            </small>
          )}
        </>
      )}
      {error && <small>{error}</small>}
    </div>
  )
}
export async function saveCover(group: number, file: Blob) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  await api('covers/' + group, {
    source: canvas.toDataURL('image/webp', 0.9).split(',')[1],
  })
}
export function CoverPicker({ b }: { b: Band }) {
  const ref = useRef<HTMLInputElement>(null)
  const custom = useLetters((s) => s.covers[b.group])
  const [busy, wait] = useState(false),
    [error, note] = useState('')
  async function upload(file?: File) {
    note('')
    wait(true)
    try {
      await flushWorkspace()
      if (!file) await api('covers/' + b.group, { reset: true })
      else {
        if (
          !/^image\/(png|jpeg|webp|gif|avif)$/i.test(file.type) ||
          file.size > 25 * 1024 * 1024
        )
          throw Error()
        await saveCover(b.group, file)
      }
      await loadLetters()
    } catch {
      note('Bild konnte nicht gespeichert werden. Nutze ein Bild bis 25 MB.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="coverPicker">
      <input
        hidden
        ref={ref}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void upload(f)
          e.target.value = ''
        }}
      />
      <button
        className="icon"
        title="Bandbild hochladen"
        aria-label="Bandbild hochladen"
        disabled={busy}
        onClick={() => ref.current?.click()}
      >
        <Camera />
      </button>
      {custom && (
        <button
          className="icon"
          disabled={busy}
          aria-label="Automatisches Cover verwenden"
          title="Automatisches Cover verwenden"
          onClick={() => upload()}
        >
          <RotateCcw />
        </button>
      )}
      {(error || busy) && <span role="status">{error || 'Speichern …'}</span>}
    </div>
  )
}

export type GalleryImage = {
  name: string
  size: number
  href: string
  src: string
}
function messageImages(m: Letter) {
  return m.files
    .filter((f) => f.image)
    .map((f) => ({
      ...f,
      href: fileURL(m.id, f.part),
      src: fileURL(m.id, f.part, true),
    }))
}

export function bandImages(letters: Letter[], uploaded: { hash?: string }[]) {
  // The editable archive wins, then the newest eligible mail copy.
  // Missing hashes must never collapse unrelated attachments.
  const seen = new Set(uploaded.map((f) => f.hash))
  return letters
    .flatMap(messageImages)
    .filter(
      (f) =>
        (f.width == null || f.width >= 150) &&
        (f.height == null || f.height >= 120) &&
        !/(?:^|[\W_])(logo|icon|signature|signatur)(?:[\W_]|$)/i.test(f.name),
    )
    .filter(({ hash }) => {
      if (!hash) return true
      if (seen.has(hash)) return false
      seen.add(hash)
      return true
    })
}
export function BandPhotos({
  images,
  uploaded,
  show,
}: {
  images: GalleryImage[]
  uploaded: GalleryImage[]
  show: (i: number) => void
}) {
  if (!images.length) return null
  const label = uploaded.length
    ? images.length +
      (images.length === 1 ? ' Bild im Bandprofil' : ' Bilder im Bandprofil')
    : images.length + (images.length === 1 ? ' Foto' : ' Fotos') + ' aus Mails'
  return (
    <>
      <button
        type="button"
        className="bandPhotos"
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => show(0)}
      >
        <Images />
        <span>
          {images.length} {images.length === 1 ? 'Bild' : 'Bilder'}
        </span>
      </button>
    </>
  )
}

function Files({ message: m }: { message: Letter }) {
  const images = messageImages(m)
  const [index, show] = useState(-1),
    [expanded, toggle] = useState(false)
  const files = m.files.filter((f) => !f.image)
  if (!m.files.length && !m.limited) return null
  return (
    <section className="enclosures" aria-label="Anhänge">
      <div className="attachmentCount flex">
        <Paperclip />
        {m.files.length} {m.files.length === 1 ? 'Anhang' : 'Anhänge'} ·{' '}
        {size(m.files.reduce((n, f) => n + f.size, 0))}
      </div>
      {m.limited && (
        <small>Große Nachricht · weitere Anhänge im Originalpostfach</small>
      )}
      {images.length > 0 && (
        <div className="imageStrip">
          {images.map((f, i) => (
            <button
              key={f.part}
              title={f.name}
              aria-label={'Bild öffnen · ' + f.name}
              onClick={() => show(i)}
            >
              <img
                loading="lazy"
                src={fileURL(m.id, f.part, true)}
                alt={f.name}
              />
            </button>
          ))}
        </div>
      )}
      <div className="downloads">
        {files.slice(0, expanded ? undefined : 4).map((f) => (
          <AttachmentDownload
            href={fileURL(m.id, f.part)}
            file={f}
            key={f.part}
          >
            <FileText />
            <span>
              <strong>{f.name}</strong>
              <small>{size(f.size)}</small>
            </span>
          </AttachmentDownload>
        ))}
      </div>
      {files.length > 4 && (
        <button className="moreFiles" onClick={() => toggle(!expanded)}>
          {expanded ? 'Weniger anzeigen' : 'Alle Dateien anzeigen'}
        </button>
      )}
      <ImageViewer images={images} index={index} show={show} />
    </section>
  )
}

export function ImageViewer({
  images,
  index,
  show,
}: {
  images: GalleryImage[]
  index: number
  show: (index: number) => void
}) {
  const file = images[index]
  const activeThumb = useCallback((thumb: HTMLButtonElement | null) => {
    if (!thumb) return
    if (thumb.parentElement?.contains(document.activeElement))
      thumb.focus({ preventScroll: true })
    thumb.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [])
  const step = (by: number) =>
    show((index + by + images.length) % images.length)
  return (
    <Dialog
      open={!!file}
      className="mediaViewer"
      slotProps={{ paper: { 'aria-label': 'Bildvorschau' } }}
      fullScreen
      onClose={() => show(-1)}
      onKeyDown={(e) => {
        if (!file || e.altKey || e.ctrlKey || e.metaKey) return
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          e.stopPropagation()
          step(e.key === 'ArrowRight' ? 1 : -1)
        }
      }}
    >
      {file && (
        <>
          <div className="viewerHeading">
            <strong title={file.name}>{file.name}</strong>
            <button
              type="button"
              className="icon windowClose"
              aria-label="Bild schließen"
              title="Bild schließen (Esc)"
              onClick={() => show(-1)}
            >
              <X />
            </button>
          </div>
          <div
            className="viewerStage"
            onClick={(event) => {
              if (event.target === event.currentTarget) show(-1)
            }}
          >
            <img key={file.href} src={file.src} alt={file.name} />
            {images.length > 1 && (
              <div
                className="viewerStrip"
                role="group"
                aria-label="Bilder der Serie"
                onWheel={(e) => {
                  if (!e.deltaX && !e.shiftKey && !e.ctrlKey)
                    e.currentTarget.scrollLeft += e.deltaY
                }}
              >
                {images.map((image, i) => (
                  <button
                    key={image.href}
                    ref={i === index ? activeThumb : undefined}
                    type="button"
                    title={image.name}
                    aria-label={`Bild ${i + 1} von ${images.length} · ${image.name}`}
                    aria-current={i === index ? 'true' : undefined}
                    tabIndex={i === index ? 0 : -1}
                    onClick={() => show(i)}
                  >
                    <img
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                      src={image.src}
                      alt=""
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div
            className="viewerControls flex"
            role="group"
            aria-label="Bildaktionen"
          >
            {images.length > 1 && (
              <>
                <button
                  className="icon"
                  type="button"
                  aria-label="Vorheriges Bild"
                  title="Vorheriges Bild (←)"
                  onClick={() => step(-1)}
                >
                  <ChevronLeft />
                </button>
                <span aria-live="polite" aria-atomic="true">
                  {index + 1} / {images.length}
                </span>
                <button
                  className="icon"
                  type="button"
                  aria-label="Nächstes Bild"
                  title="Nächstes Bild (→)"
                  onClick={() => step(1)}
                >
                  <ChevronRight />
                </button>
              </>
            )}
            <AttachmentDownload href={file.href} file={file} />
          </div>
        </>
      )}
    </Dialog>
  )
}
const verdicts: Record<string, string> = {
  venue: 'Zusage von uns',
  external: 'Zusage der Gegenseite',
  both: 'Beidseitig zugesagt',
  cancelled: 'Absage',
  open: 'Rückmeldung',
}
export function statusOf(thread?: Thread) {
  const v = thread?.verdict?.status
  return v && v !== 'open' ? verdicts[v] : undefined
}
export const WriteMail = createContext<((email: string) => void) | null>(null)
const emailToken =
  /(?<![\p{L}\d._%+'-])[\p{L}\d._%+'-]{1,64}@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.[\p{L}]{2,}(?![\p{L}\d_-])/giu

function EmailLink({ address }: { address: string }) {
  const write = useContext(WriteMail)
  if (!/^[\p{L}\d._%+'-]+@[\p{L}\d.-]+\.[\p{L}]{2,}$/iu.test(address))
    return address
  return (
    <a
      className="mailAddress"
      href={'mailto:' + address.replaceAll('%', '%25')}
      onClick={(e) => {
        if (!write || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        write(address)
      }}
    >
      {address}
    </a>
  )
}
function linkAddresses(text: string) {
  const parts: ReactNode[] = []
  let pos = 0
  for (const match of text.matchAll(emailToken)) {
    parts.push(
      text.slice(pos, match.index),
      <EmailLink key={match.index} address={match[0]} />,
    )
    pos = match.index + match[0].length
  }
  return pos ? [...parts, text.slice(pos)] : text
}
function RecipientDetails({ message: m }: { message: Letter }) {
  const groups: [string, string[]][] = [
    ['Von', [m.email]],
    ['An', m.toList ?? [m.to]],
    ['Cc', m.ccList ?? []],
    ['Weitere Empfänger', m.otherRecipients ?? []],
  ]
  return (
    <dl className="recipientDetails">
      {groups.map(
        ([label, addresses]) =>
          addresses.some(Boolean) && (
            <div
              key={label}
              className={
                addresses === m.otherRecipients
                  ? 'unsortedRecipients'
                  : undefined
              }
            >
              <dt>{label}</dt>
              <dd>
                {addresses.map((address, index) => (
                  <EmailLink key={index} address={address} />
                ))}
              </dd>
            </div>
          ),
      )}
    </dl>
  )
}
function MailText({ runs, full }: { runs: Run[]; full: boolean }) {
  // Earlier imports can have a block break between a bullet and its text.
  runs = collapsePreviewLinks(runs).map((r) => ({
    ...r,
    text: r.text.replace(/(^|\n)([ \t]*[•·▪●])[ \t]*\r?\n\s*/g, '$1$2\u00a0'),
  }))
  const text = runs.map((r) => r.text).join('')
  const boundary = text.search(
    /(?:^|\n)[ \t]*(?:On [^\n]{1,420} wrote\s*:|Am [^\n]{1,420} schrieb[^\n]{0,150}:|(?:Von|From):[^\n]*\n\s*(?:Gesendet|Sent):|_{6,}|-{3,}\s*(?:Original|Weitergeleitet|Forwarded)|>)/i,
  )
  const quoted = boundary > 0 && text.slice(0, boundary).trim().length > 0
  function range(start: number, end: number) {
    let pos = 0
    return runs.map((r, n) => {
      const offset = pos
      pos += r.text.length
      if (pos <= start || offset >= end) return null
      const part = r.text.slice(Math.max(start - offset, 0), end - offset)
      return r.url ? (
        <SmartLink key={n} item={{ ...r, text: part }} />
      ) : (
        linkAddresses(part)
      )
    })
  }
  return (
    <div className="mailbody richMail">
      {range(
        0,
        quoted
          ? text.slice(0, boundary).trimEnd().length
          : text.trimEnd().length,
      )}
      {quoted && (
        <details className="quoteTail" open={full}>
          <summary>Zitierter Verlauf</summary>
          {range(boundary, text.length)}
        </details>
      )}
    </div>
  )
}
export function ReplyContext({ draft, band }: { draft: Draft; band?: Band }) {
  const inbound = draft.replyTo
  const thread = useLetters((s) => s.inbox.get(inbound || 0))
  const removed = useLetters((s) => s.deleted.has(inbound || 0))
  const source = thread?.messages.find((m) => m.inbound === inbound && !m.sent)
  const original =
    band && (!inbound || band.receivedId === inbound) ? band : undefined
  const answer = thread?.messages.find(
    (m) => m.sent && m.id === (draft.replySentId ?? source?.answeredBy),
  )
  const [content, set] = useState<Record<number, Run[]>>({})
  const [failed, fail] = useState(false)
  const [expanded, expand] = useState<'sent' | 'received' | null>(null)
  const context = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (expanded) context.current?.scrollIntoView({ block: 'nearest' })
  }, [expanded, content])
  const id = thread?.id,
    messageId = source?.id,
    answerId = answer?.id
  useEffect(() => {
    if (!id || !messageId) return
    let active = true
    fail(false)
    api('letters/' + id)
      .then((rows: { id: number; runs: Run[] }[]) => {
        if (!active) return
        set(Object.fromEntries(rows.map((m) => [m.id, m.runs])))
        if (!rows.some((m) => m.id === messageId)) fail(true)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [id, messageId, answerId])
  if (removed)
    return (
      <div className="replyMissing">
        Die ursprüngliche Nachricht liegt im Papierkorb.
      </div>
    )
  function preview(message: Letter | undefined, sent: boolean) {
    const key = sent ? 'sent' : 'received'
    const open = expanded === key
    const label = sent ? 'Eigene Antwort' : 'Bezugsnachricht'
    const sender =
      message?.sender || message?.email || original?.sender || draft.to
    const stamp = message?.stamp || original?.receivedAt
    const body =
      (message && content[message.id]) ||
      (!sent &&
        (!source || failed) &&
        original?.body && [{ text: original.body }])
    const excerpt =
      message?.preview ??
      original?.body.trim().replace(/\s+/g, ' ').slice(0, 200)
    return (
      <div className="replyPreview">
        <div className="flex replyHeading">
          <button
            type="button"
            className="flex grow"
            aria-expanded={open}
            aria-label={label + (open ? ' einklappen' : ' ausklappen')}
            onClick={() => expand(open ? null : key)}
          >
            <ChevronDown />
            <span>
              {sent ? (
                <strong>Deine letzte Antwort</strong>
              ) : (
                <>
                  Nachricht von <strong>{sender}</strong>
                </>
              )}
            </span>
            {stamp && (
              <time dateTime={stamp}>
                {new Date(stamp).toLocaleString('de-DE', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </time>
            )}
          </button>
          {thread && message && (
            <SourceMail thread={thread} source={message.id} history />
          )}
        </div>
        {!expanded && (sent || !answer) && excerpt && (
          <button
            type="button"
            className="replySnippet"
            onClick={() => expand(key)}
          >
            {excerpt}
          </button>
        )}
        {open && (
          <div
            className="replyScroll"
            role="region"
            aria-label={
              sent ? 'Deine letzte Antwort' : 'Ursprüngliche Nachricht'
            }
            tabIndex={0}
          >
            {body ? (
              body.some((r) => r.text.trim()) ? (
                <MailText runs={body} full={false} />
              ) : (
                <small>Diese Nachricht enthält keinen Text.</small>
              )
            ) : (
              <small>
                {failed || !id
                  ? 'Ursprüngliche Nachricht nicht verfügbar.'
                  : 'Nachricht wird geladen …'}
              </small>
            )}
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="replyContext" ref={context}>
      {answer && preview(answer, true)}
      {preview(source, false)}
    </div>
  )
}
export function SourceMail({
  thread,
  source,
  history = false,
  children,
}: {
  thread: Thread
  source: number
  history?: boolean
  children?: ReactNode
}) {
  const [open, show] = useState(false)
  const write = useContext(WriteMail)
  const label = history ? 'Zum Mailverlauf' : 'Originalmail öffnen'
  const Glyph = history ? MailOpen : Expand
  const selected = thread.messages.find((m) => m.id === source)
  if (!selected) return null
  return (
    <>
      <button
        className={children ? 'hit mailSearchHit' : 'icon sourceMail'}
        type="button"
        aria-label={children ? undefined : label}
        title={label}
        onClick={() => show(true)}
      >
        {children || <Glyph />}
      </button>
      <Dialog
        open={open}
        onClose={() => show(false)}
        fullWidth
        maxWidth="md"
        className="dialog mailModal"
        aria-label={history ? 'Mailverlauf' : 'Originalmail'}
      >
        <div className="modalMailHead flex">
          {history ? 'Mailverlauf · Quelle zuerst' : 'Originalmail'}
          <span className="grow" />
          <button
            type="button"
            className="icon windowClose"
            aria-label="Mail schließen"
            onClick={() => show(false)}
          >
            <X />
          </button>
        </div>
        {open && (
          <WriteMail.Provider
            value={
              write
                ? (email) => {
                    show(false)
                    write(email)
                  }
                : null
            }
          >
            <Conversation
              thread={thread}
              focus={source}
              mode={history ? 'history' : 'original'}
            />
          </WriteMail.Provider>
        )}
      </Dialog>
    </>
  )
}
function ThreadMessage({
  m,
  match,
  mode,
  focus,
  initiallyOpen,
  children,
  canCollapse,
}: {
  m: Letter
  match?: number
  mode: string
  focus?: number
  initiallyOpen: boolean
  children: ReactNode
  canCollapse: boolean
}) {
  const [showRecipients, setRecipients] = useState(false)
  const to = m.toList?.[0] || m.to
  const extra =
    m.otherRecipients?.length || Math.max(0, (m.toList?.length || 0) - 1)
  const cc = m.ccList?.length || 0
  return (
    <details className="threadItem" open={initiallyOpen}>
      <summary className="flex">
        <span className={'avatar' + (m.sent ? ' fromUs' : '')}>
          {m.sent
            ? 'Du'
            : m.sender
                .split(/\s+/)
                .slice(0, 2)
                .map((x) => x[0])
                .join('')
                .toUpperCase()}
        </span>
        <span className="senderName">
          <strong>
            {match === m.id
              ? 'Treffer · '
              : mode === 'history' && focus === m.id
                ? 'Quelle · '
                : ''}
            {m.sent ? 'Du · Gesendet' : m.sender}
          </strong>
          {m.sent ? (
            <button
              type="button"
              className="recipientsToggle flex"
              aria-expanded={showRecipients}
              aria-label={
                showRecipients ? 'Empfänger ausblenden' : 'Empfänger anzeigen'
              }
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                e.currentTarget.closest('details')!.open = true
                setRecipients(!showRecipients)
              }}
            >
              <span>
                {to ? 'An ' + to : 'Empfänger'}
                {extra ? ' +' + extra : ''}
              </span>
              {!!cc && <b>Cc {cc}</b>}
              <ChevronDown />
            </button>
          ) : (
            <small>
              {m.email}
              {mode === 'original' && ' · An ' + m.to}
            </small>
          )}
        </span>
        {m.files.length > 0 && <Paperclip />}
        <span className="when">{time(m.stamp)}</span>
        {canCollapse && <ChevronDown />}
      </summary>
      {showRecipients && <RecipientDetails message={m} />}
      {children}
    </details>
  )
}
function ThreadInfo({
  label,
  icon,
  children,
}: {
  label: string
  icon: ReactNode
  children: ReactNode
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  return (
    <>
      <button
        type="button"
        className="threadInfo"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        {icon}
      </button>
      <Popover
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{
          paper: {
            className: 'threadInfoBox',
            role: 'dialog',
            'aria-label': label,
          },
        }}
      >
        {children}
      </Popover>
    </>
  )
}
export function Conversation({
  thread,
  fallback,
  actions,
  focus,
  mode = 'reader',
  match,
}: {
  match?: number
  mode?: 'reader' | 'original' | 'history'
  thread?: Thread
  fallback?: ReactNode
  actions?: ReactNode
  focus?: number
}) {
  const writeMail = useContext(WriteMail)
  const [rows, set] = useState<Record<number, Run[]>>({})
  const [failed, fail] = useState(false)
  const events = useDB((s) => s.events)
  const artists = useDB((s) => s.artists)
  const id = thread?.id
  const length = thread?.messages.length
  useEffect(() => {
    if (!id) return
    let active = true
    fail(false)
    api('letters/' + id)
      .then((r: { id: number; runs: Run[] }[]) => {
        if (active) set(Object.fromEntries(r.map((x) => [x.id, x.runs])))
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [id, length])
  if (!thread)
    return (
      <>
        {actions}
        {fallback}
      </>
    )
  const normal = mode === 'reader'
  const all = [...thread.messages]
    .reverse()
    .filter((m) => mode !== 'original' || m.id === focus)
  const first = match ?? (mode === 'history' ? focus : undefined)
  if (first) all.sort((a, b) => Number(b.id === first) - Number(a.id === first))
  const label = statusOf(thread)
  const hint = thread.hint
  const matched = hint && calendarArtist(artists, events, hint)
  const records = events.filter(
    (e) =>
      (e.sourceMail && all.some((m) => m.id === e.sourceMail)) ||
      (matched &&
        hint &&
        e.date === hint.date &&
        artists[e.band]?.group === matched.group),
  )
  const v = thread.verdict
  return (
    <div className="conversation">
      <h1>{all[0].subject}</h1>

      {(normal || all.length > 1 || actions) && (
        <div className="conversationActions flex">
          <div className="threadCount">
            {all.length}{' '}
            {all.length === 1
              ? 'Nachricht'
              : match
                ? 'Nachrichten · Treffer zuerst'
                : normal
                  ? 'Nachrichten · Neueste zuerst'
                  : 'Nachrichten · Quelle zuerst'}
          </div>
          {normal && !!thread.connections?.length && (
            <ConnectionButton compact thread={thread} />
          )}
          {normal && records.length > 0 && (
            <ThreadInfo label="Kalendereinträge" icon={<CalendarCheck />}>
              {records.map((e) => (
                <div key={e.id} className="calendarRecord flex">
                  <span className="grow">
                    Kalender · {kinds[e.kind]} · {pretty(e.date)} · {e.role}
                  </span>
                  <SourceMail
                    thread={thread}
                    source={
                      all.find((m) => m.id === e.sourceMail)?.id ?? hint!.source
                    }
                    history
                  />
                </div>
              ))}
            </ThreadInfo>
          )}
          {normal && label && v && (
            <ThreadInfo label="KI-Einschätzung" icon={<Sparkles />}>
              <div className="promise">
                <strong>
                  {label}
                  {v.date ? ' · ' + pretty(v.date) : ''}
                </strong>
                {v.venue && (
                  <p>
                    <b>Wir</b> „{v.venue.quote}“
                  </p>
                )}
                {v.external && (
                  <p>
                    <b>Gegenseite</b> „{v.external.quote}“
                  </p>
                )}
                {v.profile && (
                  <p>
                    <b>Band aus dem Verlauf</b> „{v.profile.quote}“{' '}
                    <SourceMail thread={thread} source={v.profile.id} />
                  </p>
                )}
                <small>
                  {v.local
                    ? 'Angebot und Antwort im Verlauf erkannt'
                    : 'KI-Einschätzung'}{' '}
                  · Keine automatische Buchung
                </small>
              </div>
            </ThreadInfo>
          )}
          {actions}
        </div>
      )}
      {normal && <Proposal thread={thread} />}
      {normal && <DismissedProposals thread={thread} />}
      {all.map((m, i) => (
        <div
          className={
            'mailCard ' +
            (m.sent ? 'own' : 'other') +
            (first === m.id ? ' sourceCard' : '')
          }
          key={m.id}
        >
          {mode !== 'original' && <SourceMail thread={thread} source={m.id} />}
          <ThreadMessage
            m={m}
            focus={focus}
            match={match}
            mode={mode}
            initiallyOpen={i === 0 || m.id === focus}
            canCollapse={all.length > 1}
          >
            <RuleTags hits={uniqueTags([m])} />
            <Files message={m} />
            {rows[m.id] ? (
              <MailLayout id={m.id} write={writeMail}>
                <MailText runs={rows[m.id]} full={mode === 'original'} />
              </MailLayout>
            ) : (
              <p>
                {failed
                  ? 'Mail konnte nicht geladen werden.'
                  : 'Mail wird geladen …'}
              </p>
            )}
            {normal && !thread.trashed && <CheckRules mail={m} />}
          </ThreadMessage>
        </div>
      ))}
    </div>
  )
}

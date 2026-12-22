import { useEffect, useRef, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import { Dialog } from '@mui/material'
import {
  ArrowUpRight,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Globe,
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
  FaSoundcloud,
  FaSpotify,
  FaTiktok,
  FaVimeo,
  FaYoutube,
} from 'react-icons/fa6'
import { api, useServer, flushWorkspace } from './Workspace'
import { useDB, type Band } from './data'
import { Proposal, matchArtist, type Hint } from './Bands'
import { live } from './mode'
import './correspondence.css'

type Run = { text: string; url?: string }
type Attachment = {
  name: string
  part: number
  size: number
  image?: string
  width?: number
  height?: number
}
type Letter = {
  id: number
  inbound?: number
  sent: boolean
  stamp: string
  sender: string
  email: string
  to: string
  recipientName: string
  subject: string
  files: Attachment[]
  photo?: number
  links: Run[]
  limited?: boolean
}
type Evidence = { id: number; quote: string }
export type Thread = {
  id: number
  hint?: Hint
  messages: Letter[]
  verdict?: {
    status: string
    date?: string
    venue?: Evidence
    external?: Evidence
  }
}
type Catalogue = {
  threads: Thread[]
  covers: Record<number, number>
  inbox: Map<number, Thread>
}
export const useLetters = create<Catalogue>(() => ({
  threads: [],
  covers: {},
  inbox: new Map(),
}))
let sequence = 0
async function load() {
  const req = ++sequence
  const data: Catalogue = await api('letters')
  if (req !== sequence) return
  const inbox = new Map<number, Thread>()
  for (const thread of data.threads)
    for (const m of thread.messages) if (m.inbound) inbox.set(m.inbound, thread)
  useLetters.setState({ ...data, inbox })
}
export function useLibrary() {
  const edition = useServer((s) => s.config?.edition)
  useEffect(() => {
    if (!live || !edition) return
    let active = true,
      retry = 0
    function attempt() {
      load().catch(() => {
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
function site(url?: string) {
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
function SmartLink({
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
function bandLetters(b: Band, artists: Band[], catalogue: Catalogue) {
  const ids = new Set(
    artists.filter((x) => x.group === b.group).map((x) => x.receivedId),
  )
  const threads = new Set<Thread>()
  for (const id of ids)
    if (id && catalogue.inbox.has(id)) threads.add(catalogue.inbox.get(id)!)
  for (const t of catalogue.threads)
    if (
      t.id === b.sourceThread ||
      t.messages.some(
        (m) =>
          !m.sent &&
          matchArtist(artists, m.email)?.group === b.group &&
          (b.manual || m.subject.toLowerCase().includes(b.name.toLowerCase())),
      )
    )
      threads.add(t)
  return [...threads]
    .flatMap((t) => t.messages)
    .filter((m) => !m.sent)
    .sort((a, c) => c.stamp.localeCompare(a.stamp))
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
  const ms = bandLetters(b, artists, cat)
  const m =
    ms.find((x) => x.inbound === b.receivedId && x.photo != null) ||
    ms.find((x) => x.photo != null)
  return m && m.photo != null ? fileURL(m.id, m.photo, true) : undefined
}
export function BandLinks({ b }: { b: Band }) {
  const artists = useDB((s) => s.artists)
  const cat = useLetters()
  const links = new Map<string, Run>()
  for (const m of bandLetters(b, artists, cat))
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
      for (const k of [...dest.searchParams.keys()])
        if (/^utm_|^si$|^fbclid$|^igsh/i.test(k)) dest.searchParams.delete(k)
      if (!links.has(dest.href)) links.set(dest.href, item)
    }
  if (!links.size) return null
  return (
    <section className="bandLinks">
      <h3>Links aus Mails</h3>
      {[...links.values()].map((item) => (
        <SmartLink key={item.url} item={item} compact />
      ))}
    </section>
  )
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
        const bitmap = await createImageBitmap(file)
        const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(bitmap.width * scale))
        canvas.height = Math.max(1, Math.round(bitmap.height * scale))
        canvas
          .getContext('2d')!
          .drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        bitmap.close()
        await api('covers/' + b.group, {
          source: canvas.toDataURL('image/webp', 0.9).split(',')[1],
        })
      }
      await load()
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

function Files({ message: m }: { message: Letter }) {
  const images = m.files.filter((f) => f.image)
  const [index, show] = useState(-1),
    [expanded, toggle] = useState(false)
  const file = images[index]
  const files = m.files.filter((f) => !f.image)
  const step = (by: number) =>
    show((index + by + images.length) % images.length)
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
          <a
            href={fileURL(m.id, f.part)}
            download={f.name}
            key={f.part}
            title={f.name}
          >
            <FileText />
            <span>
              <strong>{f.name}</strong>
              <small>{size(f.size)}</small>
            </span>
            <Download />
          </a>
        ))}
      </div>
      {files.length > 4 && (
        <button className="moreFiles" onClick={() => toggle(!expanded)}>
          {expanded ? 'Weniger anzeigen' : 'Alle Dateien anzeigen'}
        </button>
      )}
      <Dialog
        open={!!file}
        className="mediaViewer"
        maxWidth="lg"
        onClose={() => show(-1)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') step(1)
          if (e.key === 'ArrowLeft') step(-1)
        }}
      >
        {file && (
          <>
            <div className="flex">
              <strong>{file.name}</strong>
              <span className="grow" />
              {images.length > 1 && (
                <>
                  <button
                    className="icon"
                    aria-label="Vorheriges Bild"
                    onClick={() => step(-1)}
                  >
                    <ChevronLeft />
                  </button>
                  {index + 1} / {images.length}
                  <button
                    className="icon"
                    aria-label="Nächstes Bild"
                    onClick={() => step(1)}
                  >
                    <ChevronRight />
                  </button>
                </>
              )}
              <a
                className="icon"
                aria-label="Bild herunterladen"
                download={file.name}
                href={fileURL(m.id, file.part)}
              >
                <Download />
              </a>
              <button
                className="icon"
                aria-label="Bild schließen"
                onClick={() => show(-1)}
              >
                <X />
              </button>
            </div>
            <img src={fileURL(m.id, file.part, true)} alt={file.name} />
          </>
        )}
      </Dialog>
    </section>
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
export function Conversation({
  thread,
  fallback,
  focus,
}: {
  thread?: Thread
  fallback?: ReactNode
  focus?: number
}) {
  const [rows, set] = useState<Record<number, Run[]>>({})
  const [failed, fail] = useState(false)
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
  if (!thread) return <>{fallback}</>
  const all = [...thread.messages].reverse()
  const label = statusOf(thread)
  const v = thread.verdict
  return (
    <div className="conversation">
      <h1>{all[0].subject}</h1>
      <Proposal thread={thread} />
      {all.length > 1 && (
        <div className="threadCount">
          {all.length} Nachrichten · Neueste zuerst
        </div>
      )}
      {label && v && (
        <details className="promise">
          <summary>
            <Sparkles />
            {label}
            {v.date
              ? ' · ' + new Date(v.date + 'T12:00').toLocaleDateString('de-DE')
              : ''}{' '}
            <ChevronDown />
          </summary>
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
          <small>KI-Einschätzung · Kalender unverändert</small>
        </details>
      )}
      {all.map((m, i) => (
        <details
          className="threadItem"
          key={m.id}
          open={i === 0 || m.id === focus}
        >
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
              <strong>{m.sent ? 'Du · Gesendet' : m.sender}</strong>
              <small>{m.sent ? 'An ' + m.to : m.email}</small>
            </span>
            {m.files.length > 0 && <Paperclip />}
            <span className="when">{time(m.stamp)}</span>
            {all.length > 1 && <ChevronDown />}
          </summary>
          <Files message={m} />
          {rows[m.id] ? (
            <p className="mailbody richMail">
              {rows[m.id].map((r, n) =>
                r.url ? <SmartLink key={n} item={r} /> : r.text,
              )}
            </p>
          ) : (
            <p>
              {failed
                ? 'Mail konnte nicht geladen werden.'
                : 'Mail wird geladen …'}
            </p>
          )}
        </details>
      ))}
    </div>
  )
}

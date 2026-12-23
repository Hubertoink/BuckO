import { useState } from 'react'
import { Dialog } from '@mui/material'
import { CalendarDays, Plus, Sparkles, X, TriangleAlert } from 'lucide-react'
import { useDB, pretty, type Band, type Slot } from './data'
import { api, useServer } from './Workspace'
import { live } from './mode'
import { SourceMail, loadLetters, type Thread } from './Correspondence'

export type Hint = {
  date: string
  role?: string
  caution?: { id: number; quote: string }
  inferred: boolean
  excerpt: string
  email: string
  band: string
  source: number
  fromUs: boolean
}

export function matchArtist(artists: Band[], email: string, name = '') {
  const same = artists.filter(
    (b) =>
      !b.deleted &&
      b.id === b.group &&
      email &&
      b.email.toLowerCase() === email.trim().toLowerCase(),
  )
  const exact = same.filter((x) => x.name.toLowerCase() === name.toLowerCase())
  if (exact.length === 1) return exact[0]
  if (same.length === 1) return same[0]
}
function addArtist(
  name: string,
  email: string,
  city: string,
  genre: string,
  sourceThread?: number,
  website = '',
  webResearch = false,
) {
  const id = useDB.getState().artists.length
  const b: Band = {
    id,
    group: id,
    name: name.trim(),
    email: email.trim().toLowerCase(),
    city: city.trim(),
    manual: true,
    website,
    webResearch,
    sourceThread,
    bandTags: genre
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean),
    mailTags: [],
    sender: name.trim(),
    subject: '',
    body: '',
    song: '',
    time: '',
    status: 0,
    rating: 0,
    unread: false,
    star: false,
    automatic: false,
    dates: [],
    folder: -1,
    note: '',
    to: '',
    history: ['Band manuell angelegt'],
  }
  useDB.setState((s) => ({ artists: [...s.artists, b] }))
  return id
}
function ResearchChoice({
  active,
  change,
}: {
  active: boolean
  change: (value: boolean) => void
}) {
  const configured = useServer((s) => s.config?.configured)
  return configured ? (
    <div className="researchChoice">
      <label className="demoToggle">
        <input
          type="checkbox"
          checked={active}
          onChange={(e) => change(e.target.checked)}
        />
        Im Web recherchieren
      </label>
      <small>
        Bei exakt passender Website kann Bucko leere Felder für Stadt und Genres
        ergänzen.
      </small>
    </div>
  ) : null
}
export function BandForm({
  initial,
  close,
  done,
}: {
  initial?: {
    name: string
    email: string
    city: string
    genres: string[]
    sourceThread: number
  }
  close: () => void
  done?: (id: number) => void
}) {
  const [web, choose] = useState(!!useServer.getState().config?.configured)
  const [website, url] = useState('')
  const [name, set] = useState(initial?.name || ''),
    [email, address] = useState(initial?.email || ''),
    [city, town] = useState(initial?.city || ''),
    [genres, tag] = useState(initial?.genres.join(', ') || '')
  const { artists } = useDB()
  const duplicate = artists.some(
    (x) =>
      !x.deleted &&
      x.name.toLowerCase() === name.trim().toLowerCase() &&
      x.email.toLowerCase() === email.trim().toLowerCase(),
  )
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim() || duplicate) return

        const id = addArtist(
          name,
          email,
          city,
          genres,
          initial?.sourceThread,
          website.trim(),
          web,
        )
        close()
        done?.(id)
      }}
    >
      <h2>Band anlegen</h2>
      <label>
        Bandname
        <input
          autoFocus
          required
          value={name}
          onChange={(e) => set(e.target.value)}
          maxLength={100}
        />
      </label>
      <label>
        E-Mail für Zuordnung
        <input
          type="email"
          placeholder="Optional"
          value={email}
          onChange={(e) => address(e.target.value)}
        />
      </label>
      <label>
        Stadt
        <input value={city} onChange={(e) => town(e.target.value)} />
      </label>
      <label>
        Genres
        <input
          placeholder="Indie Pop, Dream Pop"
          value={genres}
          onChange={(e) => tag(e.target.value)}
        />
      </label>
      <label>
        Öffentliche Website
        <input
          type="url"
          pattern="https?://.+"
          value={website}
          maxLength={600}
          onChange={(e) => url(e.target.value)}
          onBlur={() => {
            if (website.trim() && !website.includes('://'))
              url('https://' + website.trim())
          }}
          placeholder="https://…"
        />
      </label>
      <ResearchChoice active={web} change={choose} />
      {duplicate && (
        <p role="alert">Diese Band mit dieser Adresse ist bereits vorhanden.</p>
      )}
      <div className="flex bottom">
        <button className="btn" type="button" onClick={close}>
          Abbrechen
        </button>
        <span className="grow" />
        <button className="btn primary" disabled={!name.trim() || duplicate}>
          Band speichern
        </button>
      </div>
    </form>
  )
}
export function AddBand({ done }: { done?: (id: number) => void }) {
  const [open, show] = useState(false)
  if (!live) return null
  return (
    <>
      <button type="button" className="btn" onClick={() => show(true)}>
        <Plus />
        Band anlegen
      </button>
      <Dialog
        className="dialog"
        open={open}
        onClose={() => show(false)}
        fullWidth
        maxWidth="xs"
      >
        {open && <BandForm close={() => show(false)} done={done} />}
      </Dialog>
    </>
  )
}
// Only resolve an otherwise unlinked contact against a unique band already
// on this date. Never update the profile or use a partial domain match.
export function calendarArtist(artists: Band[], events: Slot[], h: Hint) {
  const contact = matchArtist(artists, h.email, h.band)
  if (contact) return contact
  const normalize = (s: string) =>
    s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const name = normalize(h.band)
  const host = h.email.split('@')[1]?.split('.')[0] ?? ''
  const domain = normalize(host)
  const same = artists.filter((b) => {
    if (b.deleted || b.group !== b.id) return false
    const key = normalize(b.name)
    if (name) return name === key
    if (domain.length < 8 || key.length < 8 || b.email) return false
    if (key === domain) return true
    // A multi-word name can use a plural in the artist's domain.
    const words = b.name.toLowerCase().split(/\s+/).map(normalize)
    return (
      words.length >= 3 &&
      words[0].length >= 4 &&
      words[0] + 's' + words.slice(1).join('') === domain
    )
  })
  if (
    same.length === 1 &&
    events.some(
      (e) => e.date === h.date && artists[e.band]?.group === same[0].group,
    )
  )
    return same[0]
}

async function changeProposal(
  id: number,
  source: number,
  date: string,
  restore: boolean,
  reason = '',
) {
  await api('letters/proposal', { id, source, date, restore, reason })
  await loadLetters()
}

export function DismissedProposals({ thread }: { thread: Thread }) {
  const [busy, wait] = useState(false)
  const [error, warn] = useState(false)
  if (!thread.dismissals?.length) return null
  return (
    <details className="dismissedProposals">
      <summary>
        Verworfene Terminvorschläge · {thread.dismissals.length}
      </summary>
      {thread.dismissals.map((d) => (
        <div key={d.source + d.date}>
          <div className="flex between">
            <strong>{pretty(d.date)}</strong>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                wait(true)
                warn(false)
                try {
                  await changeProposal(thread.id, d.source, d.date, true)
                } catch {
                  warn(true)
                } finally {
                  wait(false)
                }
              }}
            >
              Rückgängig
            </button>
          </div>
          {d.reason && <span>{d.reason}</span>}
        </div>
      ))}
      {error && <span role="alert">Wiederherstellen fehlgeschlagen.</span>}
    </details>
  )
}
export function pendingHint(
  t: Thread,
  events: ReturnType<typeof useDB.getState>['events'],
  artists: Band[],
) {
  const h = t.hint
  if (!h) return false
  const band = calendarArtist(artists, events, h)
  return !events.some(
    (e) =>
      e.sourceThread === t.id ||
      e.sourceMail === h.source ||
      (e.date === h.date && band && artists[e.band]?.group === band.group),
  )
}
export function Proposal({
  thread: t,
  calendar = false,
  done,
}: {
  thread: Thread
  calendar?: boolean
  done?: (s: string) => void
}) {
  const [open, show] = useState(false)
  const { artists, events } = useDB()
  if (!t.hint || !pendingHint(t, events, artists)) return null
  const h = t.hint
  return (
    <>
      <button
        className={
          (calendar ? 'event proposalEvent' : 'proposalBtn') +
          (h.caution ? ' cautious' : '')
        }
        onClick={() => show(true)}
        title={h.caution?.quote || h.excerpt}
      >
        {h.caution ? <TriangleAlert /> : <Sparkles />}
        {calendar ? (
          <strong>
            {h.band || 'Band prüfen'} · {h.caution ? 'Prüfen' : 'Vorschlag'}
          </strong>
        ) : (
          <span>
            {h.band || 'Band prüfen'} · {pretty(h.date)}
            <small>
              {h.caution
                ? 'Möglicher Vorbehalt · Termin prüfen'
                : h.inferred
                  ? 'Jahr ergänzt · Datum prüfen'
                  : 'Terminvorschlag prüfen'}
            </small>
          </span>
        )}
      </button>
      <Dialog
        className="dialog"
        open={open}
        fullWidth
        maxWidth="xs"
        onClose={() => show(false)}
      >
        {open && (
          <ProposalForm thread={t} close={() => show(false)} done={done} />
        )}
      </Dialog>
    </>
  )
}
function ProposalForm({
  thread: t,
  close,
  done,
}: {
  thread: Thread
  close: () => void
  done?: (s: string) => void
}) {
  const [web, choose] = useState(!!useServer.getState().config?.configured)
  const h = t.hint!
  const { artists, events, saveSlot } = useDB()
  const [selected, pick] = useState(
    calendarArtist(artists, events, h)?.id ?? -1,
  )
  const [name, setName] = useState(h.band),
    [email, setEmail] = useState(h.email),
    [date, setDate] = useState(h.date),
    [time, setTime] = useState('20:00')
  const [dismiss, ask] = useState(false)
  const [reason, explain] = useState('')
  const [busy, wait] = useState(false)
  const [error, warn] = useState(false)
  if (dismiss)
    return (
      <form
        className="form proposalDismiss"
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          wait(true)
          warn(false)
          try {
            await changeProposal(t.id, h.source, h.date, false, reason)
            close()
          } catch {
            warn(true)
            wait(false)
          }
        }}
      >
        <h2>Vorschlag verwerfen?</h2>
        <strong>
          {h.band || h.email} · {pretty(h.date)}
        </strong>
        <p>
          Der Vorschlag verschwindet aus Kalender und Mailverlauf. Bestehende
          Termine bleiben erhalten. Im Mailverlauf kannst du das rückgängig
          machen.
        </p>
        <label>
          Grund für die KI (optional)
          <textarea
            maxLength={500}
            value={reason}
            onChange={(e) => explain(e.target.value)}
            placeholder="z. B. Band ist an diesem Tag schon eingetragen"
          />
        </label>
        <small>
          Der Hinweis gilt nur für die nächste und weitere KI-Analysen dieses
          Verlaufs.
        </small>
        {error && (
          <p role="alert">
            Der Vorschlag konnte nicht verworfen werden. Bitte aktualisiere den
            Verlauf.
          </p>
        )}
        <div className="flex bottom">
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() => ask(false)}
          >
            Zurück
          </button>
          <span className="grow" />
          <button className="btn primary" disabled={busy}>
            Verwerfen
          </button>
        </div>
      </form>
    )
  const existing = events.filter((e) => e.date === date)
  const duplicate =
    existing.some((e) => artists[e.band]?.group === selected) ||
    (selected === -1 &&
      artists.some(
        (b) =>
          !b.deleted &&
          b.name.toLowerCase() === name.trim().toLowerCase() &&
          b.email.toLowerCase() === email.toLowerCase(),
      ))
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (duplicate || (selected === -1 && !name.trim())) return
        const band =
          selected === -1
            ? addArtist(name, email, '', '', t.id, '', web)
            : selected
        saveSlot({
          id: crypto.randomUUID(),
          date,
          time,
          kind: 1,
          band,
          role: h.role || 'Headliner',
          sourceThread: t.id,
          sourceMail: h.source,
        })
        close()
        done?.(date)
      }}
    >
      <div className="flex between">
        <h2>Terminvorschlag</h2>
        <SourceMail thread={t} source={h.source} history />
      </div>
      <small className="quoteFrom">
        {h.fromUs ? 'Deine Mail' : 'Eingegangene Mail'} ·{' '}
        {new Date(
          t.messages.find((m) => m.id === h.source)!.stamp,
        ).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}
      </small>
      <blockquote className="compactProof">
        {h.excerpt.replace(/\s+/g, ' ').trim()}
      </blockquote>
      {h.caution && (
        <div className="calendarCaution">
          <div className="flex">
            <TriangleAlert />
            <strong>Möglicher Vorbehalt</strong>
            <span className="grow" />
            <SourceMail thread={t} source={h.caution.id} />
          </div>
          <p>„{h.caution.quote}“</p>
        </div>
      )}
      {h.inferred && (
        <p>Das Jahr fehlt in der Mail. Ist {pretty(h.date)} gemeint?</p>
      )}
      <label>
        Band
        <select value={selected} onChange={(e) => pick(+e.target.value)}>
          <option value="-1">Neue Band anlegen</option>
          {artists
            .filter((b) => !b.deleted && b.id === b.group)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
        </select>
      </label>
      {selected === -1 && (
        <>
          <label>
            Bandname
            <input
              value={name}
              placeholder="Band aus dem Verlauf eintragen"
              required
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            E-Mail für Zuordnung
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        </>
      )}
      {selected === -1 && <ResearchChoice active={web} change={choose} />}
      <div className="pair flex">
        <label>
          Datum
          <input
            required
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Beginn
          <input
            type="time"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
      </div>
      <p>
        Unverbindliche Option. Die Uhrzeit ist ein Vorschlag. Es wird keine Mail
        verschickt.
      </p>
      {existing.length > 0 && (
        <p className="alert">
          Am selben Tag ·{' '}
          {existing.map((e) => artists[e.band]?.name + ' ' + e.time).join(', ')}
        </p>
      )}
      {duplicate && (
        <p role="alert">
          Band oder Termin bereits vorhanden. Bitte die Zuordnung prüfen.
        </p>
      )}
      <button
        type="button"
        className="discardProposal flex"
        onClick={() => ask(true)}
      >
        <X />
        Vorschlag verwerfen
      </button>
      <div className="flex bottom">
        <button className="btn" type="button" onClick={close}>
          Abbrechen
        </button>
        <span className="grow" />
        <button className="btn primary" disabled={duplicate}>
          <CalendarDays />
          {h.caution ? 'Trotzdem als Option speichern' : 'Als Option speichern'}
        </button>
      </div>
    </form>
  )
}
export function SuggestionMenu({
  items,
  done,
}: {
  items: Thread[]
  done: (s: string) => void
}) {
  const [open, toggle] = useState(false)
  if (!items.length) return null
  return (
    <>
      <button className="proposalMenu" onClick={() => toggle(true)}>
        <Sparkles />
        Vorschläge · {items.length}
      </button>
      <Dialog
        className="dialog"
        open={open}
        fullWidth
        maxWidth="xs"
        onClose={() => toggle(false)}
      >
        <div className="form">
          <div className="close">
            <button
              aria-label="Schließen"
              className="icon"
              onClick={() => toggle(false)}
            >
              <X />
            </button>
          </div>
          <h2>Terminvorschläge</h2>
          {items.map((t) => (
            <Proposal
              key={t.id}
              thread={t}
              done={(s) => {
                toggle(false)
                done(s)
              }}
            />
          ))}
        </div>
      </Dialog>
    </>
  )
}

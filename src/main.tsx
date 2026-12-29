import { useDesktopInbox } from './DesktopInbox'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Dialog, ThemeProvider, createTheme } from '@mui/material'
import {
  PanelsTopLeft,
  ArrowRight,
  CalendarDays,
  Inbox as InboxIcon,
  Layers,
  Search,
  Settings2,
  Users,
} from 'lucide-react'
import { Inbox, Inspector } from './Inbox'
import { Calendar, Directory, Planner } from './Views'
import { DraftDock, useDraftDock } from './DraftDock'
import { SearchBox, WindowClose, Icon, type Actions } from './shared'
import { Photo } from './Player'
import { emptyDraft, useDB, pretty, type Slot, type Draft } from './data'
import './styles.css'
import './flow.css'
import { GrainFlow, Logowave, type Palette } from './GrainFlow'
import { useAI } from './assistant'
import { BandForm } from './Bands'
import { ArtistProfile } from './ArtistProfile'
import './artistProfile.css'
import { ProfileFrame } from './ProfileFrame'
import {
  WriteMail,
  replyDraft,
  forwardDraft,
  SourceMail,
  useLibrary,
  useLetters,
  useUnread,
} from './Correspondence'
import { MailDesigner } from './MailDesigner'
import { Chat } from './Chat'
import {
  Workspace,
  Preferences,
  Review,
  useCount,
  useServer,
  type Entry,
  api,
} from './Workspace'
import { live } from './mode'
import { today } from './data'

const theme = createTheme({
  palette: { mode: 'dark', primary: { main: '#c4aeff' } },
  typography: { fontFamily: 'Inter, sans-serif' },
  shape: { borderRadius: 4 },
})
const pages = ['Posteingang', 'Bookings', 'Kalender', 'Artists', 'Mail-Design']
const icons = [InboxIcon, Layers, CalendarDays, Users, PanelsTopLeft]
const demo = live ? today : '2027-10-01'
type Modal =
  | { type: 'newArtist'; date?: string }
  | { type: 'settings' | 'search' | 'review'; initial?: Entry }
  | { type: 'artist'; id: number }
  | { type: 'planner'; slot: Slot }
type MailHit = {
  thread: number
  message: number
  stamp: string
  sent: boolean
  subject: string
  sender: string
  excerpt: string
}
function MailResults({ term }: { term: string }) {
  const threads = useLetters((s) => s.threads)
  const [hits, setHits] = useState<MailHit[]>([])
  const [total, count] = useState<number>()
  const [error, warn] = useState(false)
  const [offset, more] = useState(0)
  const [loading, wait] = useState(true)
  useEffect(() => {
    let active = true
    wait(true)
    warn(false)
    const timer = setTimeout(
      () =>
        api('find', { term, offset })
          .then((data) => {
            if (!active) return
            count(data.total)
            setHits((prev) => [...prev.slice(0, offset), ...data.rows])
            wait(false)
          })
          .catch(() => {
            if (active) {
              warn(true)
              wait(false)
            }
          }),
      offset ? 0 : 180,
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [term, offset])
  return (
    <div className="mailResults">
      <h3 aria-live="polite">
        {total === undefined
          ? 'Nachrichten'
          : total + ' ' + (total === 1 ? 'Nachricht' : 'Nachrichten')}
      </h3>
      {hits.map((r) => {
        const thread = threads.find((t) => t.id === r.thread)
        return (
          thread && (
            <SourceMail
              key={r.message}
              thread={thread}
              source={r.message}
              history
            >
              <span className="flex between">
                <strong>
                  {r.sent ? 'An ' : ''}
                  {r.sender}
                </strong>
                <time>{new Date(r.stamp).toLocaleDateString('de-DE')}</time>
              </span>
              <span className="mailSubject">{r.subject}</span>
              <span className="mailExcerpt">
                {r.sent ? 'Gesendet · ' : ''}
                {r.excerpt}
              </span>
            </SourceMail>
          )
        )
      })}
      {loading ? (
        <p role="status">Durchsuche Mails …</p>
      ) : error ? (
        <p role="alert">Mails konnten nicht durchsucht werden.</p>
      ) : (
        !!total &&
        hits.length < total && (
          <button className="btn" onClick={() => more(hits.length)}>
            Weitere Treffer anzeigen
          </button>
        )
      )}
    </div>
  )
}
function App() {
  useLibrary()
  const deleted = useLetters((s) => s.deleted)
  const inbox = useLetters((s) => s.inbox)
  const locationOf = (b: (typeof artists)[number]) =>
    inbox.get(b.receivedId || 0)?.folder ?? b.folder
  const { artists, events, reset } = useDB()
  const count = useCount()
  // Keep the unfiltered first page across view changes, only for this session.
  const inboxPage = useRef<{ version: number; rows: Entry[] } | null>(null)
  const mailVersion = useServer((s) => s.config?.version)
  const { online, demo: chatDemo, enableDemo } = useAI()
  const [palette, setPalette] = useState<Palette>(() =>
    localStorage.getItem('bucko.palette') === 'sun' ? 'sun' : 'iris',
  )
  const [active, context] = useState<number>()
  const [session, newSession] = useState(0)
  const [page, go] = useState(0),
    [folder, move] = useState(0),
    [id, setId] = useState(live ? Number.MIN_SAFE_INTEGER : 0),
    [sentId, pickSent] = useState(0),
    [reading, open] = useState(false),
    [revision, reload] = useState(0)
  useEffect(() => {
    if (
      !live ||
      !page ||
      !count ||
      mailVersion === undefined ||
      inboxPage.current?.version === mailVersion
    )
      return
    let current = true
    api('review?folder=0')
      .then((rows) => {
        if (current) inboxPage.current = { version: mailVersion, rows }
      })
      .catch(() => {}) // A normal foreground refresh will retry.
    return () => {
      current = false
    }
  }, [page, count, mailVersion])
  const [month, showMonth] = useState(demo),
    [modal, show] = useState<Modal | null>(null),
    [msg, notify] = useState(''),
    [q, search] = useState('')
  const timer = useRef(0)
  const username = useServer((s) => s.config?.username)
  const { count: unread, primaryIds } = useUnread()
  const catalogue = useLetters()
  useDesktopInbox(unread, primaryIds, catalogue.threads, catalogue.loaded)
  const palettePicker = (
    <>
      {' '}
      <h3>Grain Flow</h3>
      <div className="palettes">
        {(['iris', 'sun'] as const).map((p) => (
          <button
            key={p}
            aria-pressed={palette === p}
            onClick={() => {
              localStorage.setItem('bucko.palette', p)
              setPalette(p)
            }}
          >
            <i data-tone={p} />
            {p === 'sun' ? 'Pfirsich & Gold' : 'Iris & Pink'}
          </button>
        ))}
      </div>
    </>
  )
  const close = () => show(null)
  const dock = useDraftDock()
  function compose(draft: Draft) {
    close()
    dock.start(draft)
  }
  useEffect(() => {
    if (modal) dock.focus(undefined)
  }, [modal, dock.focus])
  // Keep the address unchanged so that no mailbox details end up in the
  // URL. Only restore IDs belonging to this mounted workspace.
  const [navigationId] = useState(() => crypto.randomUUID())
  useLayoutEffect(() => {
    const current = history.state?.bucko
    const route = { navigationId, page, folder, id, sentId, reading, month }
    const state = { ...history.state, bucko: route }
    const changed =
      current?.navigationId === navigationId &&
      (current.page !== page ||
        (!page &&
          (current.folder !== folder ||
            (reading &&
              (!current.reading ||
                current.id !== id ||
                current.sentId !== sentId)))))
    if (changed) history.pushState(state, '')
    else history.replaceState(state, '')
  }, [navigationId, page, folder, id, sentId, reading, month])
  useEffect(() => {
    function restore(event: PopStateEvent) {
      const route = event.state?.bucko
      if (route?.navigationId !== navigationId) return
      show(null)
      dock.focus(undefined)
      go(route.page)
      if (route.folder !== folder) reload((n) => n + 1)
      move(route.folder)
      setId(route.id)
      pickSent(route.sentId)
      open(route.reading)
      showMonth(route.month)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [navigationId, dock.focus, folder])
  function change(f: number) {
    pickSent(0)
    move(f)
    if (live && f === 0) {
      setId(Number.MIN_SAFE_INTEGER)
      return
    }
    setId(
      (live ? [...artists].reverse() : artists).find((b) => b.folder === f)
        ?.id ?? 0,
    )
  }
  function navigate(i: number) {
    go(i)
    open(false)
    if (!i) {
      reload((n) => n + 1)
      change(0)
    }
  }
  function find() {
    search('')
    show({ type: 'search' })
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (dock.active) {
          e.preventDefault()
          return
        }
        e.preventDefault()
        find()
      }
      if (e.key === 'Escape' && !modal && !dock.active) open(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [modal, dock.active])
  const a: Actions = {
    toast(m) {
      notify(m)
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => notify(''), 2700)
    },
    select(i) {
      if (modal || page !== 0) reload((n) => n + 1)
      close()
      setId(i)
      move(locationOf(artists[i]))
      go(0)
      open(true)
    },
    profile(i) {
      show({ type: 'artist', id: i })
    },
    plan(date, eventId, artist) {
      const available = artists.filter((b) => !b.deleted)
      if (!eventId && !available.length) {
        show({ type: 'newArtist', date })
        return
      }
      const free =
        !date &&
        events
          .filter((e) => e.band === artist && e.kind === 0)
          .sort((a, b) => a.date.localeCompare(b.date))
          .find(
            (e) =>
              !events.some(
                (other) => other.date === e.date && other.kind !== 0,
              ),
          )
      const preferred =
        available.find(
          (b) =>
            b.id === id &&
            !events.some((e) => e.band === id && e.date === date),
        ) ??
        available.find(
          (b) => !events.some((e) => e.band === b.id && e.date === date),
        )
      const slot =
        events.find((e) => e.id === eventId) ??
        (free
          ? { ...free, kind: 1 }
          : {
              id: crypto.randomUUID(),
              date: date ?? month,
              band: artist ?? preferred?.id ?? available[0].id,
              time: '20:00',
              role: 'Headliner',
              kind: 1,
            })
      show({ type: 'planner', slot })
    },
    compose(mode, i) {
      const b = artists[i]
      const profile = modal?.type === 'artist'
      const fresh =
        mode === 'reply' &&
        (b.manual ||
          (profile && b.originalEmail && b.email !== b.originalEmail))
      const d =
        mode === 'reply' && !fresh
          ? replyDraft(
              { ...b, email: b.originalEmail || b.email },
              b.receivedId,
              b,
              profile,
            )
          : emptyDraft(mode === 'new' ? -1 : i)
      if (fresh || mode === 'contact') d.to = b.email
      compose(mode === 'forward' ? forwardDraft(b, i) : d)
    },
  }
  const profile = modal?.type === 'artist' ? artists[modal.id] : null
  const tokens = q.trim().toLowerCase().split(/\s+/)
  const matchBand = (fields: string[]) => {
    const text = fields.join(' ').toLowerCase()
    return tokens.every((word) => text.includes(word))
  }
  const result = artists.filter(
    (x) =>
      (!live || x.group === x.id) &&
      !x.deleted &&
      !deleted.has(x.receivedId || 0) &&
      matchBand([
        x.name,
        ...x.bandTags,
        ...x.mailTags,
        x.city,
        x.email,
        x.subject,
        x.sender,
        x.contactName || '',
        x.body,
        x.note,
        ...events.filter((e) => e.band === x.id).map((e) => pretty(e.date)),
      ]),
  )
  return (
    <WriteMail.Provider
      value={(email) => compose({ ...emptyDraft(), to: email })}
    >
      <GrainFlow palette={palette} />
      <header>
        <button
          className="brand"
          onClick={() => navigate(0)}
          aria-label="Bucko Startseite"
        >
          <Logowave />
          BUCKO
        </button>
        <nav>
          {pages.map((p, i) => {
            const Glyph = icons[i]
            return (
              <button
                key={i}
                className={page === i ? 'on' : ''}
                onClick={() => navigate(i)}
              >
                <Glyph />
                {p}
                {i === 0 && unread > 0 && <b>{unread}</b>}
              </button>
            )
          })}
        </nav>
        <div className="right flex">
          <button className="search" aria-label="Suche öffnen" onClick={find}>
            <Search />
            <span>Suchen</span>
            <kbd>Strg K</kbd>
          </button>
          <Icon label="Einstellungen" run={() => show({ type: 'settings' })}>
            <Settings2 />
          </Icon>
          <button
            className="account"
            title={
              live ? 'Workspace und Einstellungen' : 'Nikolas · Kesselhaus'
            }
            onClick={() => show({ type: 'settings' })}
          >
            {live ? username?.slice(0, 2).toUpperCase() : 'NK'}
          </button>
        </div>
      </header>
      {page === 0 ? (
        <Inbox
          inboxPage={inboxPage}
          sentId={sentId}
          incoming={(i, sent = 0) => {
            pickSent(sent)
            setId(i)
            open(true)
          }}
          review={(initial) => show({ type: 'review', initial })}
          count={count}
          context={context}
          key={'inbox-' + revision}
          id={id}
          a={a}
          folder={folder}
          change={change}
          open={reading}
          back={() => open(false)}
          edit={compose}
        />
      ) : page === 4 ? (
        <MailDesigner compose={compose} toast={a.toast} />
      ) : page === 2 ? (
        <Calendar a={a} month={month} setMonth={showMonth} />
      ) : (
        <Directory key={page} a={a} bookings={page === 1} />
      )}
      <DraftDock dock={dock} toast={a.toast} />
      <Chat
        compose={compose}
        key={'chat-' + session}
        hidden={!!modal || !!dock.active}
        band={page === 0 ? active : undefined}
      />
      <Dialog
        open={!!modal}
        onClose={close}
        fullWidth
        maxWidth={
          modal?.type === 'settings' && live
            ? 'md'
            : live && modal?.type === 'search'
              ? 'sm'
              : 'xs'
        }
        aria-label="Bucko"
        className={'dialog modal-' + modal?.type}
      >
        <WindowClose run={close} />
        {modal?.type === 'settings' && live && (
          <Preferences>{palettePicker}</Preferences>
        )}
        {modal?.type === 'settings' && !live && (
          <div className="form">
            <h2>Dein Workspace</h2>
            <h3>Kesselhaus · Nikolas</h3>
            <p>
              Interaktive Designstudie mit fiktiven Anfragen und Hörproben. Der
              Kalender startet im Oktober 2027.
            </p>
            {palettePicker}
            {
              <>
                <h3>Booking-Assistenz</h3>
                {online ? (
                  <p>
                    OpenAI ist konfiguriert. Erst eine Frage oder die
                    Genre-Analyse sendet Daten an die API.
                  </p>
                ) : (
                  <>
                    <p>
                      Für echte KI starte den lokalen Dienst mit einem
                      OpenAI-Schlüssel. Die Demo verwendet nur Textregeln und
                      Vorlagen.
                    </p>
                    <label className="demoToggle">
                      <input
                        type="checkbox"
                        checked={chatDemo}
                        onChange={(e) => enableDemo(e.target.checked)}
                      />
                      Chat-Demo für diese Sitzung
                    </label>
                  </>
                )}
                <p>Änderungen bleiben lokal. Der Mailversand ist simuliert.</p>
                <button
                  className="btn"
                  onClick={() => {
                    if (
                      confirm(
                        'Alle Änderungen, Entwürfe und Notizen in der Studie verwerfen?',
                      )
                    ) {
                      reset()
                      dock.reset()
                      newSession((n) => n + 1)
                      navigate(0)
                      showMonth(demo)
                      close()
                      a.toast('Beispieldaten zurückgesetzt')
                    }
                  }}
                >
                  Beispieldaten zurücksetzen
                </button>
              </>
            }
          </div>
        )}
        {modal?.type === 'review' && (
          <Review
            initial={modal.initial}
            close={() => {
              close()
              navigate(0)
            }}
            settings={() => show({ type: 'settings' })}
          />
        )}
        {modal?.type === 'newArtist' && (
          <BandForm
            close={close}
            done={(band) =>
              show({
                type: 'planner',
                slot: {
                  id: crypto.randomUUID(),
                  date: modal.date || today,
                  time: '20:00',
                  role: 'Headliner',
                  kind: 1,
                  band,
                },
              })
            }
          />
        )}
        {modal?.type === 'planner' && (
          <Planner
            initial={modal.slot}
            close={close}
            done={(d) => {
              showMonth(d)
              close()
              a.toast('Kalender aktualisiert')
            }}
          />
        )}

        {profile && (
          <ProfileFrame key={profile.id + (profile.deleted ? '-bin' : '')}>
            {live && !profile.deleted ? (
              <ArtistProfile b={profile} a={a} dismiss={close} />
            ) : (
              <Inspector b={profile} a={a} profile />
            )}
          </ProfileFrame>
        )}
        {modal?.type === 'search' && (
          <div className="form">
            <h2>Suchen</h2>
            <SearchBox
              autoFocus
              value={q}
              placeholder="Bands, Nachrichten und Termine"
              change={search}
            />
            {live && q.trim() && <MailResults key={q.trim()} term={q.trim()} />}
            {live && result.length > 0 && <h3>Bands und Termine</h3>}
            {result.map((b) => (
              <button
                key={b.id}
                className="hit flex"
                onClick={() => (live ? a.profile(b.id) : a.select(b.id))}
              >
                <div className="thumb">
                  <Photo id={b.id} />
                </div>
                <div>
                  <strong>{b.name}</strong>
                  <p>{b.subject}</p>
                </div>
                <span className="grow" />
                <ArrowRight />
              </button>
            ))}
            {!result.length && (!live || !q.trim()) && <p>Keine Ergebnisse</p>}
          </div>
        )}
      </Dialog>
      {msg && (!modal || modal.type === 'artist') && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </WriteMail.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <ThemeProvider theme={theme}>
    <Workspace>
      <App />
    </Workspace>
  </ThemeProvider>,
)

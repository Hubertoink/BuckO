import { useEffect, useState, type ReactNode } from 'react'
import { create } from 'zustand'
import { GrainFlow, Logowave } from './GrainFlow'
import { useDB } from './data'
import { useAI } from './assistant'
import { live } from './mode'
import {
  Inbox,
  Upload,
  ChevronRight,
  ChevronLeft,
  Settings2,
} from 'lucide-react'
import './workspace.css'

type Config = {
  configured: boolean
  username: string
  user: string
  host: string
  mail: boolean
  autoAI: boolean
  autoBand: boolean
  busy: boolean
  count: number
  checked: string
  error: boolean
}
const useServer = create<{ config?: Config; error: string; saving: boolean }>(
  () => ({ error: '', saving: false }),
)
export const useCount = () => useServer((s) => s.config?.count ?? 0)
let rev = -1,
  dirty = false,
  writing = false,
  loading = false,
  conflict = false,
  applying = false
let timeout = 0
async function api(path: string, body?: unknown) {
  const r = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' },
  )
  if (r.status === 401 && path !== 'login') {
    rev = -1
    useServer.setState({ config: undefined, error: '' })
    location.reload()
  }
  if (!r.ok) throw Error(String(r.status))
  return r.json()
}
const message = (e: unknown) =>
  String(e).includes('409')
    ? 'Änderung kollidiert mit einer anderen Sitzung. Bitte erneut prüfen.'
    : 'Vorgang fehlgeschlagen. Prüfe Verbindung und Zugangsdaten.'
function applyConfig(config: Config) {
  useServer.setState({ config })
  useAI.setState({ online: config.configured, demo: false })
}
async function refresh() {
  if (loading || dirty || writing || conflict) return
  loading = true
  const before = rev
  try {
    const result = await api('workspace?rev=' + rev)
    if (dirty || writing || rev !== before) return
    if (result.state) {
      applying = true
      useDB.setState(result.state)
      applying = false
      rev = result.revision
    }
    applyConfig(result.config)
    useServer.setState({ error: '' })
  } catch {
    useServer.setState({
      error: 'Server nicht erreichbar. Neuer Versuch folgt.',
    })
  } finally {
    loading = false
  }
}
async function save() {
  if (writing || !dirty || conflict) return
  writing = true
  dirty = false
  try {
    const { artists, events, drafts } = useDB.getState()
    const r = await api('workspace', {
      revision: rev,
      state: { artists, events, drafts },
    })
    rev = r.revision
    useServer.setState({ error: '' })
  } catch (e) {
    dirty = true
    conflict = String(e).includes('409')
    useServer.setState({
      error: conflict
        ? 'Eine zweite Sitzung hat Änderungen gespeichert. Deine Änderungen wurden nicht übertragen.'
        : 'Speichern fehlgeschlagen. Bucko versucht es erneut.',
    })
  } finally {
    writing = false
    useServer.setState({ saving: dirty })
  }
}
if (live) {
  useDB.subscribe(() => {
    if (applying || rev < 0) return
    dirty = true
    useServer.setState({ saving: true })
    clearTimeout(timeout)
    timeout = window.setTimeout(save, 400)
  })
  window.addEventListener('beforeunload', (e) => {
    if (dirty || writing) {
      e.preventDefault()
      e.returnValue = true
    }
  })
}
export function Workspace({ children }: { children: ReactNode }) {
  const { config, error, saving } = useServer()
  const [login, set] = useState(''),
    [pass, pw] = useState(''),
    [msg, notify] = useState(''),
    [start, boot] = useState(live)
  useEffect(() => {
    if (!live) return
    api('session')
      .then((r) => (r.active ? refresh() : null))
      .catch(() => notify('Server nicht erreichbar'))
      .finally(() => boot(false))
    const poll = window.setInterval(() => {
      if (rev >= 0) {
        if (dirty) void save()
        else void refresh()
      }
    }, 5000)
    return () => clearInterval(poll)
  }, [])
  if (!live) return children
  if (!config)
    return (
      <main className="signin">
        <GrainFlow palette="iris" />
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault()
            boot(true)
            notify('')
            try {
              await api('login', { user: login.trim(), password: pass })
              pw('')
              await refresh()
            } catch (e) {
              notify(
                String(e).includes('429')
                  ? 'Zu viele Versuche. Bitte eine Minute warten.'
                  : 'Anmeldung fehlgeschlagen. Prüfe deine Zugangsdaten.',
              )
            } finally {
              boot(false)
            }
          }}
        >
          <div className="brand">
            <Logowave />
            BUCKO
          </div>
          <h1>Anmelden</h1>
          <p>Privater Booking-Workspace</p>
          <label>
            Benutzername
            <input
              autoComplete="username"
              required
              value={login}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <label>
            Passwort
            <input
              type="password"
              autoComplete="current-password"
              required
              value={pass}
              onChange={(e) => pw(e.target.value)}
            />
          </label>
          {(msg || error) && <p role="alert">{msg || error}</p>}
          <button disabled={start} className="btn primary full">
            {start ? 'Verbinden …' : 'Anmelden'}
          </button>
        </form>
      </main>
    )
  return (
    <>
      {children}
      {(error || saving) && (
        <div className="syncBanner" role="status">
          {error || 'Speichern …'}{' '}
          {conflict && (
            <button
              onClick={() => {
                if (
                  confirm(
                    'Ungespeicherte Änderungen verwerfen und Serverstand laden?',
                  )
                ) {
                  dirty = false
                  location.reload()
                }
              }}
            >
              Serverstand laden
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function Preferences() {
  const c = useServer((s) => s.config)!
  const [key, apiKey] = useState(''),
    [host, server] = useState(c.host),
    [user, account] = useState(c.user),
    [pass, pw] = useState('')
  const [ai, setAI] = useState(c.autoAI),
    [auto, enable] = useState(c.autoBand)
  const [msg, note] = useState(''),
    [pending, wait] = useState(false)
  async function savePrefs(removeKey = false, disconnect = false) {
    if (
      !disconnect &&
      !removeKey &&
      (host !== c.host || user !== c.user || pass) &&
      (!host || !user || !pass)
    ) {
      note('Bitte Host, Benutzername und App-Passwort angeben.')
      return
    }
    wait(true)
    try {
      const next = await api('settings', {
        removeKey,
        disconnect,
        key,
        autoAI: ai,
        autoBand: auto,
        mail: pass ? { host, user, password: pass } : null,
      })
      applyConfig(next)
      pw('')
      apiKey('')
      server(next.host)
      account(next.user)
      setAI(next.autoAI)
      enable(next.autoBand)
      note('Einstellungen gespeichert.')
    } catch (e) {
      note(message(e))
    } finally {
      wait(false)
    }
  }
  async function logout(all: boolean) {
    if (dirty || writing) {
      note('Bitte zuerst die Synchronisierung abwarten.')
      return
    }
    try {
      await api('logout', { all })
      location.reload()
    } catch {
      note('Abmelden fehlgeschlagen.')
    }
  }
  return (
    <div className="prefs">
      <h3>Posteingang · IMAP</h3>
      <p>
        Nur lesend über TLS auf Port 993. Zum Start werden die neuesten 20
        E-Mails eingelesen, danach alle fünf Minuten neue Nachrichten.
      </p>
      <label>
        Server
        <input
          placeholder="imap.example.org"
          value={host}
          onChange={(e) => server(e.target.value)}
        />
      </label>
      <label>
        IMAP-Benutzer
        <input
          autoComplete="off"
          value={user}
          onChange={(e) => account(e.target.value)}
        />
      </label>
      <label>
        App-Passwort
        <input
          type="password"
          autoComplete="new-password"
          value={pass}
          placeholder={c.mail ? 'Gespeichert' : ''}
          onChange={(e) => pw(e.target.value)}
        />
      </label>
      {c.mail && (
        <>
          <p>
            {c.busy
              ? 'Abruf läuft …'
              : c.error
                ? 'Abruf fehlgeschlagen. Bitte Zugang prüfen.'
                : c.checked
                  ? 'Letzter Abruf · ' +
                    new Date(c.checked).toLocaleString('de-DE')
                  : 'Abruf steht aus'}
          </p>
          <div className="flex pair">
            <button
              className="btn"
              disabled={c.busy}
              onClick={() =>
                api('sync', {})
                  .then(() => note('Abruf gestartet.'))
                  .catch((e) => note(message(e)))
              }
            >
              Jetzt abrufen
            </button>
            <button onClick={() => savePrefs(false, true)}>Trennen</button>
          </div>
        </>
      )}
      <h3>KI & Routinen</h3>
      <p>
        API-Key und IMAP-Zugang werden verschlüsselt auf dem Server gespeichert.
        Die KI organisiert nur und schreibt keine E-Mails.
      </p>
      <label>
        OpenAI API-Key
        <input
          type="password"
          autoComplete="new-password"
          placeholder={
            c.configured ? 'Gespeichert · zum Ersetzen eingeben' : 'Optional'
          }
          value={key}
          onChange={(e) => apiKey(e.target.value)}
        />
      </label>
      {c.configured && (
        <button className="danger" onClick={() => savePrefs(true)}>
          API-Key entfernen
        </button>
      )}
      <label className="demoToggle">
        <input
          type="checkbox"
          checked={ai}
          disabled={!key && !c.configured}
          onChange={(e) => setAI(e.target.checked)}
        />
        Neue Mails automatisch analysieren
      </label>
      <p>
        Sendet Betreff und bis zu 12.000 Zeichen Mailtext pro Nachricht an
        OpenAI. Es können API-Kosten entstehen.
      </p>
      <label className="demoToggle">
        <input
          type="checkbox"
          checked={auto && ai}
          disabled={!ai}
          onChange={(e) => enable(e.target.checked)}
        />
        Eindeutige Bands automatisch anlegen
      </label>
      <p>
        Nur bei belegtem Bandnamen, Textbeleg und KI-Konfidenz ab 92 %.
        Spamverdacht bleibt zur Sichtung. Termine werden nie gebucht.
      </p>
      {msg && <p role="status">{msg}</p>}
      <button
        className="btn primary full"
        disabled={pending || c.busy}
        onClick={() => savePrefs()}
      >
        Einstellungen speichern
      </button>
      <div className="flex between signout">
        <button onClick={() => logout(false)}>Abmelden</button>
        <button onClick={() => logout(true)}>Alle Geräte abmelden</button>
      </div>
    </div>
  )
}
type Entry = {
  id: number
  message: { subject: string; sender: string; body: string; email: string }
  analysis: {
    band: string
    city: string
    type: string
    source: string
    genres: string[]
    dates: string[]
    evidence: string
    failed?: boolean
    support: boolean
  }
}
export function Review({
  close,
  settings,
}: {
  close: () => void
  settings: () => void
}) {
  const [rows, set] = useState<Entry[]>([]),
    [item, select] = useState<Entry | null>(null),
    [archived, archive] = useState(false)
  const [name, band] = useState(''),
    [city, town] = useState(''),
    [msg, note] = useState(''),
    [pending, wait] = useState(false)
  const c = useServer((s) => s.config)!
  const load = () =>
    api('review?archived=' + (archived ? '1' : '0'))
      .then(set)
      .catch((e) => note(message(e)))
  useEffect(() => {
    void load()
  }, [archived, c.count])
  function pick(row: Entry) {
    select(row)
    band(row.analysis.band)
    town(row.analysis.city)
    note('')
  }
  async function action(kind: string, file?: File) {
    if (dirty || writing) {
      note('Bitte kurz die Synchronisierung abwarten.')
      return
    }
    wait(true)
    try {
      if (file) {
        if (file.size > 5242880) {
          note('Die Datei darf maximal 5 MB groß sein.')
          return
        }
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result).split(',')[1])
          reader.onerror = reject
          reader.readAsDataURL(file)
        })
        const r = await api('import', { source: data })
        note(r.added ? 'Mail eingelesen.' : 'Diese Mail ist bereits vorhanden.')
      } else {
        await api('review', { id: item!.id, action: kind, name, city })
        note(
          kind === 'accept' ? 'Anfrage übernommen.' : 'Sichtung aktualisiert.',
        )
      }
      select(null)
      await refresh()
      await load()
      if (kind === 'accept') close()
    } catch (e) {
      note(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <div className="form review">
      <h2>Mail-Sichtung</h2>
      {item && (
        <button className="backReview" onClick={() => select(null)}>
          <ChevronLeft /> Zur Übersicht
        </button>
      )}
      {item ? (
        <>
          <h3>{item.message.subject}</h3>
          <p>
            {item.message.sender} · {item.message.email}
          </p>
          <div className="raw">{item.message.body}</div>
          <p>
            {item.analysis.source} ·{' '}
            {item.analysis.type === 'spam'
              ? 'Spamverdacht'
              : item.analysis.type === 'booking'
                ? 'Booking-Anfrage'
                : 'Sonstige'}{' '}
            {item.analysis.support ? '· Support' : ''}
          </p>
          <p>{[...item.analysis.genres, ...item.analysis.dates].join(' · ')}</p>
          {item.analysis.failed && (
            <p>KI-Analyse fehlgeschlagen. Textregeln wurden verwendet.</p>
          )}
          {archived ? (
            <button
              className="btn"
              onClick={() => action('review')}
              disabled={pending}
            >
              Wieder vorlegen
            </button>
          ) : (
            <>
              <label>
                Bandname
                <input value={name} onChange={(e) => band(e.target.value)} />
              </label>
              <label>
                Stadt
                <input value={city} onChange={(e) => town(e.target.value)} />
              </label>
              <div className="flex pair">
                <button
                  className="btn primary"
                  disabled={!name.trim() || pending}
                  onClick={() => action('accept')}
                >
                  Als Anfrage übernehmen
                </button>
                <button
                  className="btn"
                  disabled={pending}
                  onClick={() => action('archived')}
                >
                  Ablegen
                </button>
              </div>
              {c.configured && (
                <button
                  disabled={pending}
                  onClick={() => {
                    if (
                      confirm(
                        'Betreff und Mailtext an OpenAI zur Analyse senden?',
                      )
                    )
                      void action('analyze')
                  }}
                >
                  Mit KI analysieren
                </button>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <div className="flex pair">
            <label className="btn import">
              <Upload />
              EML importieren
              <input
                type="file"
                accept=".eml,message/rfc822"
                disabled={pending}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void action('import', f)
                  e.target.value = ''
                }}
              />
            </label>
            <button className="btn" onClick={settings}>
              <Settings2 />
              Postfach
            </button>
          </div>
          <button onClick={() => archive(!archived)}>
            {archived ? 'Offene Mails' : 'Abgelegte Mails'} anzeigen
          </button>
          <p>
            {archived ? 'Abgelegt' : 'Zur Prüfung'} · {rows.length}{' '}
            {c.autoAI && '· Automatische KI-Analyse aktiv'}
          </p>
          {rows.map((x) => (
            <button
              className="reviewRow flex"
              key={x.id}
              onClick={() => pick(x)}
            >
              <Inbox />
              <span>
                <strong>{x.message.subject}</strong>
                <br />
                {x.message.sender} ·{' '}
                {x.analysis.type === 'spam'
                  ? 'Spamverdacht'
                  : x.analysis.band || 'Prüfen'}
              </span>
              <ChevronRight />
            </button>
          ))}
          {!rows.length && <p>Keine Nachrichten in dieser Ansicht.</p>}
        </>
      )}
      {(pending || msg) && (
        <p role="status">{pending ? 'Einen Moment …' : msg}</p>
      )}
    </div>
  )
}

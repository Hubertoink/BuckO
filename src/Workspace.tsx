import { DesktopSettings, clearDesktopInbox } from './DesktopInbox'
import { useEffect, useState, type ReactNode } from 'react'
import { channels, titles, type Sources, type Promotions } from './Marketing'
import { create } from 'zustand'
import { GrainFlow, Logowave } from './GrainFlow'
import { useDB } from './data'
import { PromptEditor, type PromptRule } from './PromptEditor'
import { useAI } from './assistant'
import { live } from './mode'
import {
  Inbox,
  Upload,
  ChevronRight,
  ChevronLeft,
  Settings2,
  UserRound,
  Mail,
  Sparkles,
} from 'lucide-react'
import './workspace.css'

export type ArtistOperation = {
  scope: 'mail' | 'material' | 'web' | 'all'
  state: 'running' | 'failed' | 'done'
}
export type Activity = {
  artists?: Record<number, ArtistOperation>
  current: number
  working: boolean
  interactive: number
  busy: boolean
}
const defaultAssistance={ sites:true, search:true, pdf:false, calendar:true }
type Config = {
  senderRules?: import('../server/mail-filter').MailFilter[]
  pendingTrash?: number
  assistance?: typeof defaultAssistance
  epk?: { drive: boolean; mail: boolean; sort: boolean; summary: boolean; cover?: boolean }
  marketing?: Promotions
  marketingSources?: Sources
  marketingScan?: {
    status: string
    at: number
    added?: number
    suggested?: number
  }
  build?: string
  promptRules?: PromptRule[]
  memory?: string
  edition: number
  activity: Activity
  version: number
  pending: number
  classified: number
  failed: number
  unread: number
  unreadIds?: number[]
  mailIndex?: [
    id: number,
    historical: boolean,
    starred: boolean,
    category: string | null,
  ][]
  model: string
  models: string[]
  smtpHost?: string
  sentStatus?: string
  scan?: { remaining: number; total: number }
  configured: boolean
  username: string
  user: string
  host: string
  mail: boolean
  autoAI: boolean
  fullHistory: boolean
  historyRemaining: number
  autoBand: boolean
  artistAuto?: boolean
  busy: boolean
  count: number
  checked: string
  error: boolean
}
export const useServer = create<{
  config?: Config
  activity?: Activity
  incoming?: Entry
  error: string
  saving: boolean
}>(() => ({ error: '', saving: false }))
export const useCount = () => useServer((s) => s.config?.count ?? 0)
let rev = -1,
  researchEdition = 0,
  dirty = false,
  writing = false,
  loading = false,
  conflict = false,
  applying = false
let timeout = 0
export async function api(path: string, body?: unknown) {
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
let initialBuild = ''
function applyConfig(config: Config) {
  if (!initialBuild && config.build) initialBuild = config.build
  useServer.setState({ config, activity: config.activity })
  useAI.setState({ online: config.configured, demo: false })
}
export async function refresh() {
  if (loading || dirty || writing || conflict) return
  loading = true
  const before = rev
  try {
    // Only fetch the compact, unpaginated menu index when mail changes.
    const previous = useServer.getState().config
    const result = await api(
      'workspace?rev=' +
        rev +
        '&research=' +
        researchEdition +
        (previous?.mailIndex ? '&mailVersion=' + previous.version : ''),
    )
    if (dirty || writing || rev !== before) return
    if (result.state) {
      applying = true
      useDB.setState({ mailDesign: undefined, ...result.state })
      applying = false
      rev = result.revision
      researchEdition = result.researchEdition || 0
    }
    if (previous?.version === result.config.version)
      result.config.mailIndex ??= previous?.mailIndex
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
    const { artists, events, drafts, mailDesign } = useDB.getState()
    const r = await api('workspace', {
      revision: rev,
      state: { artists, events, drafts, mailDesign },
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
export async function flushWorkspace() {
  for (let i = 0; writing && i < 120; i++)
    await new Promise((r) => setTimeout(r, 50))
  if (dirty && !writing) await save()
  if (writing || dirty || conflict) throw Error('Sync')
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
  const [ready, finish] = useState(!live)
  const [login, set] = useState(''),
    [pass, pw] = useState(''),
    [remember, keep] = useState(true),
    [msg, notify] = useState(''),
    [start, boot] = useState(live)
  useEffect(() => {
    if (!live) return
    clearDesktopInbox()
    api('session')
      .then((r) => (r.active ? refresh() : null))
      .catch(() => notify('Server nicht erreichbar'))
      .finally(() => {
        boot(false)
        finish(true)
      })
    const poll = window.setInterval(() => {
      if (rev >= 0) {
        if (dirty) void save()
        else void refresh()
      }
    }, 5000)
    let checking = false
    const monitor = window.setInterval(async () => {
      if (rev < 0 || checking || document.hidden) return
      checking = true
      try {
        const data = await api('activity')
        const s = useServer.getState()
        if (data.version !== s.config?.version) await refresh()
        else if (
          data.current !== s.activity?.current ||
          data.interactive !== s.activity?.interactive ||
          JSON.stringify(data.artists) !==
            JSON.stringify(s.activity?.artists) ||
          data.busy !== s.activity?.busy ||
          data.working !== s.activity?.working
        )
          useServer.setState({ activity: data })
      } catch {
      } finally {
        checking = false
      }
    }, 1600)
    return () => {
      clearInterval(poll)
      clearInterval(monitor)
    }
  }, [])
  if (!live) return children
  if (!ready)
    return (
      <main className="signin">
        <div className="brand">
          <Logowave /> BUCKO
        </div>
      </main>
    )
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
              await api('login', {
                user: login.trim(),
                password: pass,
                remember,
              })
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
          <label className="demoToggle remember">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => keep(e.target.checked)}
            />
            Auf diesem Gerät angemeldet bleiben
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
      {initialBuild &&
        config?.build &&
        initialBuild !== config.build &&
        !saving &&
        !error && (
          <div className="syncBanner" role="status">
            Bucko wurde aktualisiert.{' '}
            <button onClick={() => location.reload()}>
              Neue Version laden
            </button>
          </div>
        )}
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

function Memory({ value, set }: { value: string; set: (s: string) => void }) {
  const events = useDB((s) => s.events)
  const dates = [
    ...new Set(events.filter((e) => e.kind === 2).map((e) => e.date)),
  ]
  const times = dates.map((d) =>
    new Date(d + 'T12:00').toLocaleDateString('de-DE', { weekday: 'long' }),
  )
  const common = [...new Set(times)]
    .map((day) => ({ day, n: times.filter((x) => x === day).length }))
    .sort((a, b) => b.n - a.n)[0]
  const tip =
    common && common.n >= 3 && common.n > dates.length / 2
      ? 'Konzerte finden bei uns meistens am ' + common.day + ' statt.'
      : ''
  return (
    <section className="memory">
      <label>
        <strong>Booking-Wissen</strong>
        <textarea
          rows={4}
          maxLength={1600}
          placeholder="Wer bucht für welchen Club? Welche Konzertreihen, Spieltage oder Ausnahmen gibt es?"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <p>
        Nach dem Speichern erhält OpenAI diese Angaben bei künftigen Analysen
        als Kontext. Deine Einträge kannst du hier ändern oder löschen. Keine
        Zugangsdaten eintragen.
      </p>
      {tip && !value.includes(tip) ? (
        <div className="memoryTip">
          <small>
            Aus dem Kalender · {common.n} von {dates.length} bestätigten
            Konzerttagen
          </small>
          <p>{tip}</p>
          <button
            className="btn"
            type="button"
            disabled={value.length + tip.length >= 1600}
            onClick={() => set([value, tip].filter(Boolean).join('\n'))}
          >
            Vorschlag übernehmen
          </button>
        </div>
      ) : (
        <small>
          Häufige Spieltage schlägt Bucko anhand bestätigter Termine vor. Du
          entscheidest, was bleibt.
        </small>
      )}
    </section>
  )
}
export function Preferences({ children }: { children: ReactNode }) {
  const [page, go] = useState(0)
  const [smtpStatus, setSMTP] = useState('')
  const sections = [
    ['Profil', UserRound],
    ['E-Mail · IMAP', Mail],
    ['KI & Routinen', Sparkles],
  ] as const
  const c = useServer((s) => s.config)!
  const [sources, changeSources] = useState<Sources>(
    c.marketingSources || {
      website: '',
      facebook: '',
      instagram: '',
      enabled: false,
    },
  )
  const scan = c.marketingScan
  const [memory, remember] = useState(c.memory || '')
  const [promptRules, editPrompts] = useState(c.promptRules || [])
  const [previousRules, rememberRules] = useState(c.promptRules || [])
  const [previousMemory, saved] = useState(c.memory || '')
  const [key, apiKey] = useState(''),
    [host, server] = useState(c.host),
    [user, account] = useState(c.user),
    [pass, pw] = useState('')
  const [fullHistory, includeHistory] = useState(!!c.fullHistory)
  const [assistance,setAssistance]=useState(c.assistance??defaultAssistance)
  const [epk, setEpk] = useState(
    { cover:true, ...(c.epk ?? { drive: true, mail: true, sort: true, summary: true }) },
  )
  const [ai, setAI] = useState(c.autoAI),
    [auto, enable] = useState(c.autoBand)
  const [artistAuto, setArtistAuto] = useState(c.artistAuto !== false)
  const [msg, note] = useState(''),
    [pending, wait] = useState(false)
  const [model, chooseModel] = useState(c.model)
  const [status, indicate] = useState(''),
    [attempt, retry] = useState(0)
  useEffect(() => {
    if (!key.trim() && !c.configured) {
      indicate('')
      return
    }
    let current = true
    indicate('checking')
    const timer = setTimeout(
      () => {
        api('check-key', { key: key.trim(), model, test: attempt > 0 })
          .then((r) => {
            if (current) indicate(r.status)
          })
          .catch(() => {
            if (current) indicate('offline')
          })
      },
      attempt ? 0 : 700,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [key, c.configured, model, attempt])
  const hints: Record<string, string> = {
    checking: 'Verbindung wird geprüft …',
    ok: 'API erreichbar · Modell verfügbar',
    verified: 'Testanalyse erfolgreich',
    generation:
      'Modell gefunden, Analyse fehlgeschlagen. Prüfe Kontingent und Berechtigungen.',
    key: 'API-Key ungültig',
    access: 'Kein Zugriff auf dieses Modell',
    limit: 'API-Limit erreicht',
    offline: 'OpenAI nicht erreichbar',
  }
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
    if (sources.enabled && !removeKey) {
      if (!key && !c.configured)
        return note('Bitte zuerst einen OpenAI-Key hinterlegen.')
      if (!channels.some((ch) => sources[ch].trim()))
        return note(
          'Bitte mindestens eine öffentliche Marketing-Quelle eintragen.',
        )
    }
    const marketingSources = { ...sources }
    for (const ch of channels) {
      const value = sources[ch].trim()
      marketingSources[ch] = value
      if (!value) continue
      let u: URL
      try {
        u = new URL(value)
      } catch {
        return note(
          'Bitte eine vollständige Adresse für ' +
            titles[ch] +
            ' eingeben, z. B. https://' +
            (ch === 'website' ? 'club.de' : ch + '.com/club'),
        )
      }
      if (!/^https?:$/.test(u.protocol))
        return note(
          'Die Adresse für ' +
            titles[ch] +
            ' muss mit https:// oder http:// beginnen.',
        )
      if (!u.hostname.includes('.') || u.port || u.username || u.password)
        return note(
          'Bitte für ' +
            titles[ch] +
            ' eine öffentliche Adresse ohne Zugangsdaten oder Port eingeben.',
        )
      if (ch === 'website') continue
      if (u.hostname.replace(/^(www|m)\./, '') !== ch + '.com')
        return note(
          'Die Adresse für ' + titles[ch] + ' muss zu ' + ch + '.com gehören.',
        )
      if (ch === 'facebook') {
        if (
          !/^\/(?!events(?:\/|$))[a-z0-9._-]+(?:\/events)?\/?$/i.test(
            u.pathname,
          )
        )
          return note(
            'Bitte die Facebook-Seite oder ihre Veranstaltungsübersicht angeben, z. B. facebook.com/club/events/. Einzelne Termine gehören in den Kalender.',
          )
      } else if (!/^\/[a-z0-9._-]+\/?$/i.test(u.pathname))
        return note(
          'Bitte das Instagram-Profil angeben, z. B. https://instagram.com/club/',
        )
    }
    const prompts = promptRules.map((r) => ({ ...r, prompt: r.prompt.trim() }))
    if (prompts.some((r) => !r.prompt))
      return note('Bitte leere KI-Regeln ausfüllen oder löschen.')
    if (new Set(prompts.map((r) => r.prompt)).size !== prompts.length)
      return note('Bitte doppelte KI-Regeln entfernen.')
    if (prompts.reduce((n, r) => n + r.prompt.length, 0) > 12000)
      return note('Die Regeln dürfen zusammen bis zu 12.000 Zeichen enthalten.')
    wait(true)
    try {
      const next = await api('settings', {
        promptRules: prompts,
        marketingSources,
        previousRules,
        memory,
        previousMemory,
        model,
        removeKey,
        disconnect,
        key,
        autoAI: ai,
        fullHistory,
        epk,assistance,
        autoBand: auto,
        artistAuto,
        mail: pass ? { host, user, password: pass } : null,
      })
      applyConfig(next)
      setSMTP('')
      changeSources(next.marketingSources)
      rememberRules(next.promptRules || [])
      editPrompts(next.promptRules || [])
      saved(next.memory || '')
      remember(next.memory || '')
      pw('')
      retry(0)
      apiKey('')
      server(next.host)
      account(next.user)
      setAI(next.autoAI)
      includeHistory(next.fullHistory)
      if (next.epk) setEpk({cover:true,...next.epk})
      if(next.assistance)setAssistance(next.assistance)
      enable(next.autoBand)
      setArtistAuto(next.artistAuto !== false)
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
    <div className="form prefs">
      <div className="prefHead">
        <h2>Dein Workspace</h2>
      </div>
      <div className="prefTabs" role="group" aria-label="Einstellungsbereich">
        {sections.map(([title, Icon], i) => (
          <button
            key={title}
            aria-label={title}
            title={title}
            aria-pressed={page === i}
            onClick={() => go(i)}
          >
            <Icon />
            <span>{title}</span>
          </button>
        ))}
      </div>
      <div className="prefBody" key={page}>
        {page === 0 && (
          <>
            <div className="prefGrid">
              <section>
                <h3>Dein Profil</h3>
                <div className="prefUser flex">
                  <span>{c.username.slice(0, 2).toUpperCase()}</span>
                  <strong>{c.username}</strong>
                </div>
                <p>Privater Workspace · Synchronisierung aktiv</p>
              </section>
              <section>
                {children}
                <p>Das Farbschema gilt auf diesem Gerät.</p>
              </section>
            </div>
            <DesktopSettings />
            <div className="flex between signout">
              <button onClick={() => logout(false)}>Abmelden</button>
              <button onClick={() => logout(true)}>Alle Geräte abmelden</button>
            </div>
          </>
        )}
        {page === 1 && (
          <div className="prefGrid">
            <section>
              <h3>Posteingang · IMAP</h3>
              <p>
                Abruf über TLS auf Port 993. Bucko lädt den Posteingang und
                gesendete Nachrichten mit Anhängen. Neue Mails werden alle fünf
                Minuten abgerufen.
                {c.scan?.total != null && (
                  <>
                    <br />
                    {c.scan.total - c.scan.remaining} von {c.scan.total}{' '}
                    Nachrichten eingelesen
                  </>
                )}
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
            </section>
            <section>
              <h3>Synchronisierung</h3>
              {!!c.pendingTrash && (
                <p role="status">
                  {c.pendingTrash} noch im IMAP-Papierkorb abzulegen.
                  {c.error && ' Bitte Papierkorb und IMAP-MOVE-Unterstützung prüfen.'}
                </p>
              )}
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
                    <button
                      disabled={c.busy}
                      onClick={() => savePrefs(false, true)}
                    >
                      Trennen
                    </button>
                  </div>
                </>
              )}
              {c.mail && (
                <p>
                  {c.sentStatus === 'ok'
                    ? 'Kontakte und „Gesendet“ synchronisiert.'
                    : c.sentStatus === 'missing'
                      ? 'Kein Ordner für gesendete Nachrichten gefunden.'
                      : c.sentStatus === 'error'
                        ? 'Empfänger konnten nicht abgerufen werden.'
                        : ''}
                </p>
              )}
              {!c.mail && <p>Noch kein Postfach verbunden.</p>}
              {c.mail && (
                <div className="outgoingSettings">
                  <h3>Postausgang · SMTP</h3>
                  {c.smtpHost ? (
                    <>
                      <p>
                        {c.smtpHost} · TLS · 465
                        <br />
                        {c.user}
                      </p>
                      <p>
                        Ein Klick auf „Senden“ verschickt die Mail direkt über
                        dieses Postfach. Bucko legt eine Kopie in „Gesendet“ ab.
                      </p>
                      <button
                        className="btn"
                        disabled={smtpStatus === 'Prüfe Zugang …'}
                        onClick={async () => {
                          setSMTP('Prüfe Zugang …')
                          try {
                            const r = await api('outgoing', {
                              action: 'verify',
                            })
                            setSMTP(
                              r.ok
                                ? 'SMTP-Anmeldung erfolgreich.'
                                : r.auth
                                  ? 'Anmeldung fehlgeschlagen. Prüfe dein App-Passwort.'
                                  : 'SMTP nicht erreichbar.',
                            )
                          } catch {
                            setSMTP('Prüfung fehlgeschlagen.')
                          }
                        }}
                      >
                        Versandzugang prüfen
                      </button>
                      <p role="status">{smtpStatus}</p>
                    </>
                  ) : (
                    <p>
                      Der Versand ist derzeit für STRATO-Postfächer mit
                      imap.strato.de verfügbar.
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
        {page === 2 && (
          <>
            <div className="prefGrid">
              <Memory value={memory} set={remember} />
              <PromptEditor rules={promptRules} change={editPrompts} />
            </div>
            <div className="prefGrid connection">
              <section>
                <h3>OpenAI</h3>
                <label>
                  Modell
                  <select
                    aria-label="Modell"
                    value={model}
                    onChange={(e) => {
                      retry(0)
                      chooseModel(e.target.value)
                    }}
                  >
                    {c.models.map((m) => (
                      <option key={m} value={m}>
                        {(
                          {
                            'gpt-6.2-sol': 'GPT-6.2 Sol',
                            'gpt-6.3-astra': 'GPT-6.3 Astra',
                            'gpt-5.4-mini': 'GPT-5.4 mini',
                          } as Record<string, string>
                        )[m] || m}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  API-Key und IMAP-Zugang werden verschlüsselt auf dem Server
                  gespeichert. Die KI erstellt auf Wunsch Textvorschläge im
                  Chat. Sie versendet keine E-Mails.
                </p>
                <label>
                  OpenAI API-Key{' '}
                  {status && <i aria-hidden className={'keyDot ' + status} />}
                  <input
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      c.configured
                        ? 'Gespeichert · zum Ersetzen eingeben'
                        : 'Optional'
                    }
                    value={key}
                    onChange={(e) => {
                      retry(0)
                      apiKey(e.target.value)
                    }}
                  />
                </label>
                {status && (
                  <div className="checkKey" role="status">
                    {hints[status]}{' '}
                    {status !== 'checking' && (
                      <button
                        type="button"
                        title="Kurzer kostenpflichtiger Test ohne persönliche Daten"
                        onClick={() => retry((n) => n + 1)}
                      >
                        Testanalyse
                      </button>
                    )}
                  </div>
                )}
                {c.configured && (
                  <button className="danger" onClick={() => savePrefs(true)}>
                    API-Key entfernen
                  </button>
                )}
              </section>
              <section>
                <h3>Automatische Abläufe</h3>
                <label className="demoToggle">
                  <input
                    type="checkbox"
                    checked={ai}
                    disabled={!key && !c.configured}
                    onChange={(e) => setAI(e.target.checked)}
                  />
                  Neue Mails automatisch analysieren
                </label>
                <label className="historyScope">
                  Zeitraum für die KI
                  <select
                    aria-label="Zeitraum für die KI"
                    value={fullHistory ? 'all' : 'recent'}
                    disabled={!ai}
                    onChange={(e) => includeHistory(e.target.value === 'all')}
                  >
                    <option value="recent">
                      30 Tage und ältere Mails mit Zukunftstermin
                    </option>
                    <option value="all">Gesamter Mailverlauf</option>
                  </select>
                </label>
                {ai && fullHistory && (
                  <p className="historyScopeInfo">
                    {c.fullHistory && c.autoAI
                      ? (c.pending
                          ? 'In der Warteschlange · ' + c.pending
                          : 'Nachanalyse der Eingänge abgeschlossen.') +
                        (c.failed ? ' Fehlgeschlagen · ' + c.failed : '')
                      : 'Zusätzliche Eingänge · ' +
                        c.historyRemaining +
                        '. Nach dem Speichern startet die Analyse im Hintergrund. Es können zusätzliche API-Kosten entstehen.'}
                  </p>
                )}
                <p>
                  Die Suche umfasst immer alle synchronisierten Mails außer dem
                  Papierkorb.
                </p>
                <p>
                  OpenAI erhält Betreff, bis zu 12.000 Zeichen Mailtext pro
                  Eingang und ggf. Bandname und Stadt. Für Zusagen werden auch
                  gesendete Mails und Zitate als Kontext einbezogen (bis zu zehn
                  Nachrichten und 12.000 Zeichen je Verlauf, ohne Anhänge). Bei Bedarf kann die KI weitere passende Auszüge aus dem freigegebenen Zeitraum, Banddaten und Kalenderbelegungen abrufen. Es können API-Kosten entstehen.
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
                  Nur bei belegtem Bandnamen, Textbeleg und KI-Konfidenz ab 92
                  %. Spamverdacht bleibt zur Sichtung. Termine werden nie
                  gebucht.
                </p>
              </section>
            </div>
            <section className="epkRights">
              <h3>Artist-Automatisierung</h3>
              <label className="demoToggle">
                <input
                  type="checkbox"
                  checked={ai && epk.summary && artistAuto}
                  disabled={!ai || !epk.summary}
                  onChange={(e) => setArtistAuto(e.target.checked)}
                />
                Artist-Profile automatisch prüfen
              </label>
              <p>
                Bei aktiver Mailanalyse und Bandtext-Auswertung prüft Bucko neue Bewerbungen und gespeicherte Pressetexte im gewählten Zeitraum. OpenAI erhält Banddaten, passende Mailauszüge, öffentliche Links und bei Bedarf belegte Kalenderdaten. Eigene Angaben bleiben erhalten.
              </p>
              {([
                ['sites','Öffentliche Bandseiten und Web-EPKs lesen','Bucko darf verlinkte öffentliche Seiten abrufen und deren Text und Medienverweise mit OpenAI auswerten. Für Cloud-Ordner fragt Bucko jedes Mal nach.'],
                ['search','Fehlende Artist-Infos im Web recherchieren','Bei Bedarf darf die KI mit Bandname, Ort und öffentlicher Website suchen. Die manuelle Websuche bleibt separat verfügbar.'],
                ['pdf','PDF-Anhänge bei der Profilprüfung lesen','Mit aktivierter PDF-Freigabe darf Bucko passende Mail-PDFs auslesen und Text und Links an OpenAI übermitteln. Dateien werden erst beim Import gespeichert.'],
                ['calendar','Kalendervorschläge anzeigen','Die KI darf Angebote und Antworten zusammenführen. Verbindlich eintragen kannst nur du.']
              ] as const).map(([field,title,help])=><div key={field}>
                <label className="demoToggle"><input type="checkbox" checked={assistance[field]} onChange={e=>setAssistance({...assistance,[field]:e.target.checked})}/>{title}</label>
                <p>{help}</p>
              </div>)}
              <h3>KI-Rechte für Pressematerial</h3>
              <p>
                Du startest jeden Dateiimport im Bandprofil. Bucko ersetzt weder
                Profilbild noch Bandinfo ohne deine Bestätigung.
              </p>
              {(
                [
                  [
                    'drive',
                    'Web-EPKs, Proton Drive und Google Drive öffnen',
                    'Erst nach deinem Klick lädt Bucko unterstützte Dateien zur Auswahl. Nur die angekreuzten Dateien werden ins Profil übernommen. Jeder Zugriff gilt einmalig.',
                  ],
                  [
                    'mail',
                    'PDF-Anhänge aus Bewerbungen importieren',
                    'Bucko liest Text und Links auf dem eigenen Server. Externe Links bleiben geschlossen.',
                  ],
                  [
                    'sort',
                    'Material mit OpenAI sortieren',
                    'Für Uploads und Importe erhält OpenAI Dateinamen, ggf. Bildvorschauen und bis zu 3.200 Zeichen Text. Bei einem PDF-Pressekit prüft die KI bis zu sechs eingebettete Bilder und speichert ein passendes Bandfoto separat. Ohne KI sortiert Bucko lokal.',
                  ],
                  [
                    'cover',
                    'Freies Profilbild mit KI auswählen',
                    'Bei aktiver KI-Sortierung erhält OpenAI bis zu 24 kleine Vorschauen aus deinen Bandfotos. Mit Artist-Automatisierung und Webfreigabe kann Bucko auch bis zu acht Fotos von der Bandwebsite prüfen. Eigene Cover bleiben erhalten.',
                  ],
                  [
                    'summary',
                    'Bandtexte mit OpenAI auswerten',
                    'Erlaubt Profilprüfungen, Kurzprofile, EPK-Auswertung und Bandtexte aus Uploads. OpenAI erhält Bandname, ggf. Stadt, öffentliche Linkziele und bis zu 10.000 Zeichen je Aufruf.',
                  ],
                ] as const
              ).map(([field, title, help]) => (
                <div key={field}>
                  <label className="demoToggle">
                    <input
                      type="checkbox"
                      checked={epk[field]}
                      onChange={(e) =>
                        setEpk({ ...epk, [field]: e.target.checked })
                      }
                    />
                    {title}
                  </label>
                  <p>{help}</p>
                </div>
              ))}
              <details>
                <summary>Importhinweise</summary>
                <p>
                  Bis 32 MB pro Datei, 150 MB je Import. ZIP und Ordner werden
                  in Einzeldateien aufgeteilt. Die Textvorschau umfasst maximal
                  20.000 Zeichen aus TXT, Markdown oder PDFs mit Textebene bis
                  40 Seiten. Bei Proton Drive werden bis zu 24 Dateien aus bis
                  zu acht Unterordnern importiert. Identische Dateien werden
                  übersprungen.
                </p>
                <p>
                  Audiodateien werden lokal eingeordnet. OpenAI-Aufrufe setzen
                  einen API-Key voraus und können Kosten verursachen.
                </p>
              </details>
            </section>
            <div className="prefGrid connection">
              <section>
                <h3>Marketing</h3>
                <label className="demoToggle">
                  <input
                    type="checkbox"
                    checked={sources.enabled}
                    onChange={(e) =>
                      changeSources({ ...sources, enabled: e.target.checked })
                    }
                  />
                  Öffentliche Beiträge wöchentlich suchen
                </label>
                <p>
                  Bucko sucht nach fehlenden Links für bis zu sechs bestätigte
                  Abende in den nächsten 90 Tagen. Datum, Bandnamen, öffentliche
                  Suchbegriffe und Quellen gehen dafür an die OpenAI-Websuche.
                  Es können API-Kosten entstehen.
                </p>
                <p>
                  Eindeutige Treffer werden ergänzt. Weitere Vorschläge kannst
                  du im Kalender prüfen. Instagram und Facebook sind öffentlich
                  oft nur teilweise auffindbar. Bucko veröffentlicht nichts.
                </p>
                {scan && (
                  <p role="status">
                    {new Date(scan.at).toLocaleDateString('de-DE')} ·{' '}
                    {scan.status === 'running'
                      ? Date.now() - scan.at > 180000
                        ? 'Suche unterbrochen'
                        : 'Suche läuft …'
                      : scan.status === 'ok'
                        ? scan.added +
                          ' Links ergänzt' +
                          (scan.suggested
                            ? ' · ' + scan.suggested + ' zur Prüfung'
                            : '')
                        : scan.status === 'cancelled'
                          ? 'Suche abgebrochen'
                          : 'Suche fehlgeschlagen'}
                  </p>
                )}
              </section>
              <section>
                <h3>Öffentliche Quellen</h3>
                <label>
                  Konzertreihe (optional)
                  <input
                    maxLength={100}
                    value={sources.series || ''}
                    placeholder="Name oder Kürzel"
                    onChange={(e) =>
                      changeSources({ ...sources, series: e.target.value })
                    }
                  />
                </label>
                <label>
                  Spielort (optional)
                  <input
                    maxLength={100}
                    value={sources.venue || ''}
                    placeholder="Club und Stadt"
                    onChange={(e) =>
                      changeSources({ ...sources, venue: e.target.value })
                    }
                  />
                </label>
                {channels.map((ch) => (
                  <label key={ch}>
                    {titles[ch]}
                    {ch === 'facebook'
                      ? '-Seite oder Veranstaltungsübersicht'
                      : ch === 'instagram'
                        ? '-Profil'
                        : ''}
                    <input
                      type="url"
                      maxLength={600}
                      value={sources[ch]}
                      placeholder={
                        ch === 'website'
                          ? 'https://club.de/konzerte'
                          : ch === 'facebook'
                            ? 'https://facebook.com/club/events/'
                            : 'https://instagram.com/club'
                      }
                      onChange={(e) =>
                        changeSources({ ...sources, [ch]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </section>
            </div>
          </>
        )}
      </div>
      {(page !== 0 || msg) && (
        <footer className="flex">
          <span role="status">{msg}</span>
          {page !== 0 && (
            <button
              className="btn primary"
              disabled={
                pending ||
                (c.busy && !!pass) ||
                (!!key.trim() && !['ok', 'verified'].includes(status))
              }
              onClick={() => savePrefs()}
            >
              Einstellungen speichern
            </button>
          )}
        </footer>
      )}
    </div>
  )
}
export const categories: Record<string, string> = {
  booking: 'Anfrage',
  reply: 'Rückmeldung',
  confirmation: 'Terminbestätigung',
  cancellation: 'Absage',
  spam: 'Spamverdacht',
  other: 'Sonstiges',
  done: 'Erledigt',
}
export type Entry = {
  historical?: boolean
  unread: boolean
  starred: boolean
  queued: boolean
  received_at: string
  id: number
  message: {
    received: string
    subject: string
    sender: string
    body: string
    email: string
  }
  analysis: {
    band: string
    city: string
    type: string
    model?: string
    source: string
    genres: string[]
    dates: string[]
    evidence: string
    failed?: boolean
    support: boolean
  }
}
export function Review({
  initial,
  close,
  settings,
}: {
  close: () => void
  initial?: Entry
  settings: () => void
}) {
  const [rows, set] = useState<Entry[]>([]),
    [item, select] = useState<Entry | null>(initial ?? null),
    [archived, archive] = useState(false)
  const [name, band] = useState(initial?.analysis.band || ''),
    [city, town] = useState(initial?.analysis.city || ''),
    [msg, note] = useState(''),
    [pending, wait] = useState(false)
  const c = useServer((s) => s.config)!
  const load = () =>
    api('review?archived=' + (archived ? '1' : '0'))
      .then(set)
      .catch((e) => note(message(e)))
  useEffect(() => {
    void load()
  }, [archived, c.version])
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
            {item.analysis.source} · {categories[item.analysis.type]}{' '}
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
              {c.configured &&
                !item.queued &&
                (item.analysis.failed || item.analysis.source !== 'KI') && (
                  <button
                    disabled={pending}
                    onClick={() => void action('analyze')}
                  >
                    Mit KI analysieren · Text an OpenAI senden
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
            {archived ? 'Abgelegt' : 'Ohne Bandzuordnung'} · {rows.length}{' '}
            {!archived &&
              (c.pending
                ? '· KI analysiert noch ' + c.pending
                : '· ' + c.classified + ' mit KI eingeordnet')}
          </p>
          {!archived && c.failed > 0 && c.autoAI && (
            <button
              disabled={!!c.pending}
              onClick={() =>
                api('reclassify', {})
                  .then(refresh)
                  .catch((e) => note(message(e)))
              }
            >
              {c.failed} fehlgeschlagen · Erneut analysieren
            </button>
          )}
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
                {x.queued ? 'Analyse läuft' : categories[x.analysis.type]}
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

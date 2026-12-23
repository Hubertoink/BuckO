import { useEffect, useState } from 'react'
import {
  Mail,
  Globe,
  Megaphone,
  Check,
  Plus,
  Pencil,
  ArrowUpRight,
  ChevronRight,
  Trash2,
  X,
} from 'lucide-react'
import { FaInstagram, FaFacebook } from 'react-icons/fa6'
import { useDB, pretty, type Slot } from './data'
import { api, useServer, refresh } from './Workspace'
import { Icon, WindowClose, type Actions } from './shared'
import { live } from './mode'
import { EventMail, useEventMail } from './EventMail'
import './marketing.css'

export const channels = ['website', 'instagram', 'facebook'] as const
type Channel = (typeof channels)[number]
export const titles = {
  website: 'Website',
  instagram: 'Instagram',
  facebook: 'Facebook',
}
const icons = { website: Globe, instagram: FaInstagram, facebook: FaFacebook }
export type Sources = Record<Channel, string> & {
  enabled: boolean
  series?: string
  venue?: string
}
type Suggestion = {
  id: number
  channel: Channel
  url: string
  reason: string
  excerpt: string
}
type Night = Partial<Record<Channel, { url: string; auto: boolean } | null>> & {
  suggestions?: Suggestion[]
}
export type Promotions = Record<string, Night>
export const progress = (links: Night = {}) =>
  channels.filter((k) => links[k]?.url).length

export function usePromotions() {
  const remote = useServer((s) => s.config?.marketing)
  const [demo, setDemo] = useState<Promotions>(() =>
    live ? {} : JSON.parse(localStorage.getItem('bucko-marketing') || '{}'),
  )
  async function save(date: string, channel: Channel, url: string) {
    if (live) {
      const marketing = await api('marketing', { date, channel, url })
      useServer.setState((s) =>
        s.config ? { config: { ...s.config, marketing } } : {},
      )
    } else {
      const data = {
        ...demo,
        [date]: { ...demo[date], [channel]: url ? { url, auto: false } : null },
      }
      localStorage.setItem('bucko-marketing', JSON.stringify(data))
      setDemo(data)
    }
  }
  return { links: remote || demo, save }
}
type Save = ReturnType<typeof usePromotions>['save']
export function LinkSuggestions({
  date,
  channel,
}: {
  date: string
  channel?: Channel
}) {
  const suggestions = useServer((s) => s.config?.marketing?.[date]?.suggestions)
  const [busy, wait] = useState(false),
    [error, warn] = useState('')
  async function decide(id: number, accept: boolean) {
    if (busy) return
    wait(true)
    warn('')
    try {
      const marketing = await api('marketing/decision', { date, id, accept })
      useServer.setState((s) =>
        s.config ? { config: { ...s.config, marketing } } : {},
      )
    } catch {
      warn(
        'Bitte prüfe den aktuellen Stand. Die Zuordnung konnte nicht gespeichert werden.',
      )
      await refresh()
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {suggestions
        ?.filter((s) => !channel || s.channel === channel)
        .map((s) => (
          <div className="linkSuggestion" key={s.id}>
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              {titles[s.channel]} · Beitrag prüfen <ArrowUpRight />
            </a>
            <blockquote>„{s.excerpt}“</blockquote>
            <span>{s.reason}</span>
            <div>
              <button
                className="btn primary"
                disabled={busy}
                onClick={() => decide(s.id, true)}
              >
                <Check />
                Übernehmen
              </button>
              <button disabled={busy} onClick={() => decide(s.id, false)}>
                Verwerfen
              </button>
            </div>
          </div>
        ))}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
function ChannelLink({
  date,
  channel,
  links,
  save,
}: {
  date: string
  channel: Channel
  links: Night
  save: Save
}) {
  const title = titles[channel],
    Symbol = icons[channel],
    entry = links[channel],
    url = entry?.url || ''
  const [editing, edit] = useState(false),
    [input, set] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false)
  function start() {
    set(url)
    warn('')
    edit(true)
  }
  async function submit(value: string) {
    if (busy) return
    if (value) {
      try {
        const u = new URL(value)
        if (
          !['http:', 'https:'].includes(u.protocol) ||
          u.username ||
          u.password ||
          !u.hostname.includes('.') ||
          (channel !== 'website' &&
            u.hostname.replace(/^(www|m)\./, '') !== channel + '.com')
        )
          throw Error()
      } catch {
        return warn(
          'Bitte einen gültigen ' + title + '-Link mit https:// eintragen.',
        )
      }
    }
    wait(true)
    try {
      await save(date, channel, value)
      edit(false)
    } catch {
      warn(
        'Link konnte nicht gespeichert werden. Prüfe Adresse und Verbindung.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <div className={'promoRow ' + channel}>
      <div className="flex">
        <Symbol />
        <b className="grow">{title}</b>
        {entry?.auto && <small>KI-Fund</small>}
        {!editing &&
          (url ? (
            <Icon label={title + ' bearbeiten'} run={start}>
              <Pencil />
            </Icon>
          ) : (
            <button
              className="promoAdd"
              onClick={start}
              aria-label={title + ' verlinken'}
            >
              <Plus /> Link
            </button>
          ))}
      </div>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (input.trim()) void submit(input.trim())
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              edit(false)
            }
          }}
        >
          <input
            required
            autoFocus
            aria-label={title + '-Link'}
            placeholder="https://…"
            value={input}
            maxLength={600}
            onChange={(e) => set(e.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <div className="flex">
            {url && (
              <button type="button" disabled={busy} onClick={() => submit('')}>
                <Trash2 /> Entfernen
              </button>
            )}
            <span className="grow" />
            <button
              type="button"
              aria-label="Abbrechen"
              disabled={busy}
              onClick={() => edit(false)}
            >
              <X />
            </button>
            <button className="btn primary" disabled={busy || !input.trim()}>
              <Check />
              Speichern
            </button>
          </div>
        </form>
      ) : url ? (
        <a href={url} target="_blank" rel="noopener noreferrer">
          <span>{url.replace(/^https?:\/\/(www\.)?/, '')}</span>
          <ArrowUpRight />
        </a>
      ) : (
        <small>
          {entry === null
            ? 'Entfernt · automatische Suche pausiert'
            : 'Noch kein Link'}
        </small>
      )}
      {!editing && !entry && <LinkSuggestions date={date} channel={channel} />}
    </div>
  )
}
function SearchNight({ date }: { date: string }) {
  const configured = useServer((s) => s.config?.configured)
  const [busy, wait] = useState(false),
    [result, setResult] = useState('')
  async function start() {
    if (busy) return
    wait(true)
    setResult('')
    try {
      const answer = await api('marketing/search', { date })
      setResult(answer.text.split('\n').slice(1).join('\n') || answer.text)
      await refresh()
    } catch {
      setResult('Suche unterbrochen. Bitte prüfe die Verbindung.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="nightSearch">
      <button className="btn" disabled={busy || !configured} onClick={start}>
        <Globe />
        {busy
          ? 'Öffentliche Quellen werden geprüft …'
          : 'Fehlende Links suchen'}
      </button>
      {result && <p role="status">{result}</p>}
      <p>
        {configured
          ? 'Die Websuche kann API-Kosten verursachen. Eindeutige Treffer werden direkt ergänzt.'
          : 'Bitte zuerst einen OpenAI-Key hinterlegen.'}{' '}
        Quellen und wöchentliche Suche unter Einstellungen → KI &amp; Routinen →
        Marketing.
      </p>
    </div>
  )
}
export function Marketing({
  selection,
  select,
  nights,
  openDates,
  links,
  save,
  a,
}: {
  selection: string
  select: (d: string) => void
  nights: Map<string, Slot[]>
  openDates: string[]
  links: Promotions
  save: Save
  a: Actions
}) {
  const artists = useDB((s) => s.artists)
  const slots = nights.get(selection)
  const list = selection === 'list'
  const open = list || !!slots
  const matches = useEventMail(slots)
  const [viewMail, showMail] = useState(false)
  const mail = !!slots && viewMail
  useEffect(() => {
    if (!open || list) showMail(false)
  }, [open, list])
  const done = progress(links[selection])
  useEffect(() => {
    if (!open) return
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('.MuiModal-root'))
        select('')
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [open, select])
  return (
    <div className={'promoSlide' + (open ? ' shown' : '')}>
      {open && (
        <>
          <button
            className="promoShade"
            aria-label="Zurück zum Kalender"
            onClick={() => select('')}
          />
          <aside
            className="promo"
            aria-label={mail ? 'E-Mails' : 'Marketing'}
            key={selection}
          >
            <WindowClose run={() => select('')} />
            <div className="promoBanner">
              {list ? (
                <div className="flex">
                  <Megaphone /> Marketing
                </div>
              ) : (
                <div
                  className="promoTabs flex"
                  role="group"
                  aria-label="Konzertabend"
                >
                  <button aria-pressed={!mail} onClick={() => showMail(false)}>
                    <Megaphone /> Marketing
                  </button>
                  <button aria-pressed={mail} onClick={() => showMail(true)}>
                    <Mail /> E-Mails <span>{matches.length}</span>
                  </button>
                </div>
              )}
              <div className="promoHead">
                <h2>{list ? 'Offene Abende' : pretty(selection)}</h2>
                {slots?.map((s) => (
                  <button
                    key={s.id}
                    aria-label={'Termin bearbeiten · ' + artists[s.band].name}
                    onClick={() => a.plan(s.date, s.id, s.band)}
                  >
                    <span className="grow">{artists[s.band].name}</span>
                    <small>
                      {s.time} · {s.role}
                    </small>
                    <Pencil />
                  </button>
                ))}
              </div>
            </div>
            {mail && (
              <div className="promoContent">
                <EventMail matches={matches} />
              </div>
            )}
            <div className="promoContent" hidden={mail}>
              {list ? (
                <>
                  {!openDates.length && (
                    <p>Für diesen Monat sind keine Links offen.</p>
                  )}
                  {openDates.map((d) => (
                    <button
                      key={d}
                      className="promoNight"
                      onClick={() => select(d)}
                    >
                      <span className="grow">
                        <small>{pretty(d)}</small>
                        <b>
                          {nights
                            .get(d)
                            ?.map((s) => artists[s.band].name)
                            .join(' + ')}
                        </b>
                        <small>
                          {links[d]?.suggestions?.length
                            ? 'Vorschlag prüfen · '
                            : 'Offen · '}
                          {channels
                            .filter((ch) => !links[d]?.[ch])
                            .map((ch) => titles[ch])
                            .join(', ')}
                        </small>
                      </span>
                      <ChevronRight />
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <div className="promoMeter">
                    <div className="flex">
                      <b className="grow">{done} von 3 Links</b>
                      <span className={done === 3 ? 'complete' : ''}>
                        {done === 3 ? 'Vollständig' : 3 - done + ' offen'}
                      </span>
                    </div>
                    <div className="flex">
                      {channels.map((k) => (
                        <i
                          key={k}
                          className={links[selection]?.[k] ? 'filled' : ''}
                        />
                      ))}
                    </div>
                  </div>
                  {channels.map((ch) => (
                    <ChannelLink
                      key={ch}
                      channel={ch}
                      date={selection}
                      links={links[selection] || {}}
                      save={save}
                    />
                  ))}
                  {live && done < 3 && <SearchNight date={selection} />}
                </>
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  )
}

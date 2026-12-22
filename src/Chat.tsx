import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Minus, Sparkles, Trash2, Plus } from 'lucide-react'
import { ask, type Turn, useAI } from './assistant'
import { matchArtist } from './Bands'
import { useDB, pretty, kinds } from './data'
import { useLetters, statusOf } from './Correspondence'
import { useServer, categories } from './Workspace'
import { live } from './mode'
export function Chat({ band, hidden }: { band?: number; hidden: boolean }) {
  const active = useServer(
    (s) => !!(s.activity?.current || s.activity?.interactive),
  )
  const pendingCount = useServer((s) => s.config?.pending || 0)
  const { online, demo } = useAI()
  const [open, toggle] = useState(false)
  const { artists, patch } = useDB()
  const b = band === undefined ? undefined : artists[band]
  const incoming = useServer((s) => s.incoming)
  const id = b?.id ?? (incoming ? -incoming.id - 1 : -1)
  const [chats, set] = useState<Record<number, Turn[]>>({})
  const [inputs, edit] = useState<Record<number, string>>({})
  const [pending, busy] = useState<{ id: number; text: string } | null>(null)
  const [error, fail] = useState<number | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [position, move] = useState<{ left: number; top: number }>()
  const drag = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const reset = () => move(undefined)
    window.addEventListener('resize', reset)
    return () => window.removeEventListener('resize', reset)
  }, [])
  const turns = chats[id] ?? []
  const value = inputs[id] ?? ''
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [open, hidden, id, turns.length, pending])
  useEffect(() => {
    if (open && !hidden) input.current?.focus()
  }, [open, hidden])
  const processing = !!(pending || active || pendingCount)
  const progress = pendingCount
    ? 'KI analysiert · ' + pendingCount + ' verbleibend'
    : 'KI arbeitet …'
  if ((!online && !demo) || hidden) return null
  async function send(question: string) {
    if (!question.trim() || pending) return
    busy({ id, text: question })
    fail(null)
    edit((prev) => ({ ...prev, [id]: '' }))
    try {
      // Imported messages already have an analysis. Reuse it for common questions.
      const a = incoming?.analysis
      const t = useLetters
        .getState()
        .inbox.get(incoming?.id ?? b?.receivedId ?? 0)
      const linked = t?.hint && matchArtist(artists, t.hint.email, t.hint.band)
      const scheduled =
        t &&
        useDB
          .getState()
          .events.find(
            (e) =>
              (e.sourceMail && t.messages.some((m) => m.id === e.sourceMail)) ||
              (linked &&
                e.date === t.hint?.date &&
                artists[e.band]?.group === linked.group),
          )
      const askStatus =
        t &&
        (t.verdict || t.hint) &&
        /zugesagt|zusage|bestätig|stand|abgesagt|absage|wann|datum|termin|vereinbart|gebucht|fix\b/i.test(
          question,
        ) &&
        !/schreib|entwurf|draft|verfass|formulier/i.test(question)
      const memory = useServer.getState().config?.memory
      const answer =
        /booking.wissen|was (?:weißt|weisst|merkst) du (?:dir|über (?:uns|mich))|gedächtnis|typische spieltag/i.test(
          question,
        )
          ? {
              genres: [],
              text:
                memory ||
                'Unter Einstellungen → Booking-Wissen kannst du die Rolle, den Club und typische Spieltage hinterlegen.',
            }
          : askStatus && t
            ? {
                genres: [],
                text: [
                  statusOf(t) ||
                    (t.verdict
                      ? 'Keine eindeutige Zusage im analysierten Verlauf.'
                      : 'Terminhinweis aus der Mail'),
                  t.verdict?.status !== 'open' &&
                    t.verdict?.venue &&
                    'Wir · „' + t.verdict.venue.quote + '“',
                  t.verdict?.status !== 'open' &&
                    t.verdict?.external &&
                    'Gegenseite · „' + t.verdict.external.quote + '“',
                  scheduled
                    ? 'Kalender · ' +
                      kinds[scheduled.kind] +
                      ' · ' +
                      pretty(scheduled.date) +
                      ' · ' +
                      scheduled.role
                    : t.hint
                      ? 'Vorschlag · ' +
                        pretty(t.hint.date) +
                        (t.hint.inferred ? ' (Jahr ergänzt, bitte prüfen)' : '')
                      : t.verdict?.date && pretty(t.verdict.date),
                ]
                  .filter(Boolean)
                  .join('\n'),
              }
            : incoming && a
              ? {
                  genres: [],
                  text: /schreib|entwurf|draft|verfass|formulier/i.test(
                    question,
                  )
                    ? 'Ich organisiere Anfragen und schreibe keine E-Mails.'
                    : /genre|stil/i.test(question)
                      ? a.genres.join(', ') || 'Kein Genre eindeutig belegt.'
                      : /termin|wann|datum/i.test(question)
                        ? a.dates.join(', ') ||
                          'Keine konkreten Termine mit Jahresangabe.'
                        : /spam/i.test(question)
                          ? a.type === 'spam'
                            ? 'Spamverdacht'
                            : 'Kein eindeutiger Spamverdacht.'
                          : [
                              categories[a.type],
                              a.band,
                              a.city,
                              a.genres.join(', '),
                              a.dates.join(', '),
                              a.evidence,
                            ]
                              .filter(Boolean)
                              .join('\n'),
                }
              : await ask(question, b, turns)
      set((prev) => ({ ...prev, [id]: [...turns, { question, answer }] }))
    } catch {
      fail(id)
      edit((prev) => ({ ...prev, [id]: question }))
    } finally {
      busy(null)
      input.current?.focus()
    }
  }
  return (
    <div
      className="floatChat"
      style={
        open && position
          ? { ...position, bottom: 'auto', right: 'auto' }
          : undefined
      }
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.nativeEvent.stopImmediatePropagation()
          toggle(false)
        }
      }}
    >
      {open ? (
        <div className="chatWindow" role="dialog" aria-label="Bucko Chat">
          <div
            className="chatHead flex"
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as Element).closest('button'))
                return
              const bar = e.currentTarget,
                rect = bar.parentElement!.getBoundingClientRect()
              drag.current = {
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
              }
              bar.setPointerCapture(e.pointerId)
            }}
            onLostPointerCapture={() => (drag.current = null)}
            onPointerMove={(e) => {
              if (
                !drag.current ||
                !e.currentTarget.hasPointerCapture(e.pointerId)
              )
                return
              const box = e.currentTarget.parentElement!
              move({
                left: Math.max(
                  8,
                  Math.min(
                    innerWidth - box.offsetWidth - 8,
                    e.clientX - drag.current.x,
                  ),
                ),
                top: Math.max(
                  8,
                  Math.min(
                    innerHeight - box.offsetHeight - 8,
                    e.clientY - drag.current.y,
                  ),
                ),
              })
            }}
          >
            <Sparkles />
            <strong>
              {processing ? progress : 'Bucko ' + (online ? 'KI' : 'Demo')}
            </strong>
            <span className="grow" />
            <button
              className="icon"
              title="Verlauf leeren"
              disabled={!!pending || !turns.length}
              onClick={() => set({ ...chats, [id]: [] })}
            >
              <Trash2 />
            </button>
            <button
              className="icon"
              aria-label="Chat minimieren"
              onClick={() => toggle(false)}
            >
              <Minus />
            </button>
          </div>
          <div className="chatContext">
            {b
              ? b.name + ' · ' + b.subject
              : incoming?.message.subject || 'Konzertkalender'}
          </div>
          <div className="chatList" ref={list} aria-live="polite">
            {!turns.length && !pending && (
              <>
                <h3>
                  {b
                    ? 'Was möchtest du über ' + b.name + ' wissen?'
                    : incoming
                      ? 'Was möchtest du zur Mail wissen?'
                      : 'Wie kann ich bei der Planung helfen?'}
                </h3>
                {(b || incoming
                  ? [
                      'Mail zusammenfassen',
                      'Genres erkennen',
                      'Termine prüfen',
                      'Spam prüfen',
                    ]
                  : ['Termine anzeigen']
                ).map((x) => (
                  <button key={x} className="prompt" onClick={() => send(x)}>
                    {x}
                  </button>
                ))}
                <p className="privacy">
                  {online
                    ? live
                      ? b
                        ? 'Zur Analyse gehen deine Frage, der Betreff und bis zu 12.000 Zeichen Mailtext an OpenAI.'
                        : incoming
                          ? 'Verwendet die vorhandene Einordnung.'
                          : 'Kalenderdaten werden lokal angezeigt.'
                      : 'Beim Senden gehen deine Frage, der Chatverlauf und ' +
                        (b
                          ? 'die angezeigte Mail mit Booking-Daten'
                          : 'die Kalendereinträge') +
                        ' an OpenAI.'
                    : 'Lokale Demo mit Textregeln und Vorlagen. Kein API-Aufruf.'}
                </p>
              </>
            )}
            {turns.map(({ question, answer }, i) => (
              <div key={i}>
                <p className="bubble">{question}</p>
                <p>{answer.text}</p>
                {b &&
                  answer.genres.map((genre) => (
                    <div key={genre} className="resultTag">
                      <strong>{genre}</strong>
                      {(['bandTags', 'mailTags'] as const).map((key) => (
                        <button
                          key={key}
                          disabled={b[key].some(
                            (t) => t.toLowerCase() === genre.toLowerCase(),
                          )}
                          onClick={() =>
                            patch(
                              b.id,
                              { [key]: [...b[key], genre] },
                              genre +
                                ' · ' +
                                (key === 'mailTags' ? 'E-Mail' : 'Band') +
                                ' · ' +
                                (online ? 'KI-Vorschlag' : 'Textregel'),
                            )
                          }
                        >
                          <Plus />
                          {key === 'mailTags' ? 'Mail' : 'Band'}
                        </button>
                      ))}
                    </div>
                  ))}
              </div>
            ))}
            {pending?.id === id && (
              <>
                <p className="bubble">{pending.text}</p>
                <p>Analysiere …</p>
              </>
            )}
            {error === id && (
              <p role="alert">
                Keine Antwort erhalten. Prüfe den API-Zugang und versuche es
                erneut.
              </p>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              send(value)
            }}
          >
            <input
              ref={input}
              value={value}
              onChange={(e) => edit({ ...inputs, [id]: e.target.value })}
              placeholder="Frage stellen …"
              aria-label="Frage stellen"
              maxLength={1200}
            />
            <button
              disabled={!!pending || !value.trim()}
              className="icon"
              aria-label="Frage senden"
            >
              <ArrowUp />
            </button>
          </form>
        </div>
      ) : (
        <button
          className={'chatLaunch' + (processing ? ' processing' : '')}
          title={processing ? progress : online ? 'Bucko KI' : 'Chat-Demo'}
          aria-label="Chat öffnen"
          onClick={() => toggle(true)}
        >
          <Sparkles />
          {processing && (
            <span className="aiLive" role="status">
              {progress}
            </span>
          )}
        </button>
      )}
    </div>
  )
}

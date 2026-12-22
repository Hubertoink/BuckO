import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Minus, Sparkles, Trash2, Plus } from 'lucide-react'
import { ask, type Turn, useAI } from './assistant'
import { useDB } from './data'
import { live } from './mode'
export function Chat({ band, hidden }: { band?: number; hidden: boolean }) {
  const { online, demo } = useAI()
  const [open, toggle] = useState(false)
  const { artists, patch } = useDB()
  const b = band === undefined ? undefined : artists[band]
  const id = b?.id ?? -1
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
  if ((!online && !demo) || hidden) return null
  async function send(question: string) {
    if (!question.trim() || pending) return
    busy({ id, text: question })
    fail(null)
    edit((prev) => ({ ...prev, [id]: '' }))
    try {
      const answer = await ask(question, b, turns)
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
            <strong>Bucko {online ? 'KI' : 'Demo'}</strong>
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
            {b ? b.name + ' · ' + b.subject : 'Konzertkalender'}
          </div>
          <div className="chatList" ref={list} aria-live="polite">
            {!turns.length && !pending && (
              <>
                <h3>
                  {b
                    ? 'Was möchtest du über ' + b.name + ' wissen?'
                    : 'Wie kann ich bei der Planung helfen?'}
                </h3>
                {(b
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
          className="chatLaunch"
          title={online ? 'Bucko KI' : 'Chat-Demo'}
          aria-label="Chat öffnen"
          onClick={() => toggle(true)}
        >
          <Sparkles />
        </button>
      )}
    </div>
  )
}

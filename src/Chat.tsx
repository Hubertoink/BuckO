import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ArrowUp,
  ChevronsRight,
  Copy,
  Check,
  Minus,
  Sparkles,
  Trash2,
  Plus,
} from 'lucide-react'
import { ask, type Turn, type Answer, useAI } from './assistant'
import { useDB } from './data'
import { ChatDesign, type Compose } from './DesignTools'
import { useLetters, SourceMail } from './Correspondence'
import { useServer, api, refresh } from './Workspace'
import { LinkSuggestions } from './Marketing'
import { live } from './mode'
import { SenderRule } from './MailOrganization'

// Only animate the verified result. An unverified model answer may be
// replaced entirely during evidence checks on the server.
function RevealingText({ text, finish }: { text: string; finish: () => void }) {
  const [shown, show] = useState('')
  const node = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const glyphs =
      typeof Intl.Segmenter === 'function'
        ? Array.from(
            new Intl.Segmenter('de').segment(text),
            (part) => part.segment,
          )
        : Array.from(text)
    const duration = Math.min(4400, Math.max(350, glyphs.length * 13))
    let frame = 0,
      count = 0,
      visible = ''
    const start = performance.now()
    const step = (now: number) => {
      const next = Math.max(
        1,
        Math.ceil(((now - start) * glyphs.length) / duration),
      )
      if (next >= glyphs.length) {
        finish()
        return
      }
      if (next > count) {
        visible += glyphs.slice(count, next).join('')
        count = next
        show(visible)
      }
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [text, finish])
  useLayoutEffect(() => {
    const list = node.current?.closest('.chatList')
    if (list && list.scrollHeight - list.clientHeight - list.scrollTop < 50)
      list.scrollTop = list.scrollHeight
  }, [shown])
  return (
    <span aria-hidden="true" ref={node} className="revealingText">
      {shown}
    </span>
  )
}
function DraftText({ text, children }: { text: string; children: ReactNode }) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'failed'>('ready')
  return (
    <div className="draftText">
      <div className="flex between">
        <strong>Vorschlag · nicht versendet</strong>
        <button
          type="button"
          className="flex"
          aria-label="Vorschlag kopieren"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text)
              setStatus('copied')
            } catch {
              setStatus('failed')
            }
          }}
        >
          {status === 'copied' ? <Check /> : <Copy />}
          <span role="status">
            {status === 'copied' ? 'Kopiert' : 'Kopieren'}
          </span>
        </button>
      </div>
      <p>{children}</p>
      {status === 'failed' && (
        <small role="alert">
          Bitte den Text markieren und manuell kopieren.
        </small>
      )}
    </div>
  )
}
function EvidenceList({ answer }: { answer: Answer }) {
  const threads = useLetters((s) => s.threads)
  return (
    <>
      {answer.partial && (
        <p className="partialSearch">
          Große Treffermenge · {answer.inspected} von {answer.total} Quellen
          geprüft. Grenze die Frage für weitere Treffer ein.
        </p>
      )}
      {answer.sources?.map((s, i) => {
        const thread =
          s.message &&
          threads.find((t) => t.messages.some((m) => m.id === s.message))
        const kind = {
          external: 'Eingang',
          venue: 'Gesendet',
          quotedHistory: 'Zitierter Verlauf',
          artist: 'Bandprofil',
          calendar: 'Kalender',
        }[s.type]
        return (
          <div key={i} className="chatSource">
            <div className="flex between">
              <strong>{s.label}</strong>
              {thread && s.message && (
                <SourceMail
                  thread={thread}
                  source={s.message}
                  history={s.type !== 'quotedHistory'}
                />
              )}
            </div>
            <small>
              {kind}
              {s.date
                ? ' · ' +
                  new Date(s.date + 'T12:00').toLocaleDateString('de-DE')
                : ''}
            </small>
            <blockquote>„{s.quote}“</blockquote>
          </div>
        )
      })}
      {answer.scanned !== undefined && answer.scanned > 0 && (
        <small className="searchInfo">
          {answer.scanned}{' '}
          {answer.scanned === 1 ? 'Mail durchsucht' : 'Mails durchsucht'}
          {answer.excerpts ? ' · Lange Mails auszugsweise geprüft' : ''}
        </small>
      )}
    </>
  )
}
export function Chat({
  band,
  hidden,
  compose,
}: {
  band?: number
  hidden: boolean
  compose: Compose
}) {
  const active = useServer(
    (s) => !!(s.activity?.current || s.activity?.interactive),
  )
  const pendingCount = useServer((s) => s.config?.pending || 0)
  const { online, demo } = useAI()
  const [open, toggle] = useState(false)
  const [sender, chooseSender] = useState('')
  const { artists, patch } = useDB()
  const b = band === undefined ? undefined : artists[band]
  const incoming = useServer((s) => s.incoming)
  const focused = useLetters((s) =>
    s.inbox.get(b?.receivedId ?? incoming?.id ?? 0),
  )
  const [selected, scope] = useState<number>()
  const local = live && focused && selected === focused.id ? focused : undefined
  const id = live ? (local?.id ?? -1) : (b?.id ?? -1)
  const [chats, set] = useState<Record<number, Turn[]>>({})
  const [inputs, edit] = useState<Record<number, string>>({})
  const [pending, busy] = useState<{ id: number; text: string } | null>(null)
  const [error, fail] = useState<number | null>(null)
  const [revealing, reveal] = useState<Answer>()
  const finish = useCallback(() => reveal(undefined), [])
  useEffect(finish, [id, hidden, open, finish])
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const [position, move] = useState<{ left: number; top: number }>()
  const drag = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const reset = () => move(undefined)
    window.addEventListener('resize', reset)
    return () => window.removeEventListener('resize', reset)
  }, [])
  const turns = chats[id] ?? []
  const value = inputs[id] ?? ''
  useLayoutEffect(() => {
    const field = input.current
    if (!field) return
    const resize = () => {
      field.style.height = 'auto'
      field.style.height = field.scrollHeight + 'px'
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [value, open, hidden, id, online, demo])
  useEffect(() => {
    const el = list.current
    if (!el) return
    if (live && !pending && turns.length)
      el.scrollTop = (el.lastElementChild as HTMLElement)?.offsetTop - 12
    else el.scrollTop = el.scrollHeight
  }, [open, hidden, id, turns.length, pending])
  useEffect(() => {
    if (open && !hidden) input.current?.focus()
  }, [open, hidden])
  const processing = !!(pending || active || pendingCount)
  const progress = pendingCount
    ? 'KI analysiert · ' + pendingCount + ' verbleibend'
    : 'KI arbeitet …'
  if ((!online && !demo) || hidden) return null
  async function send(question: string, date?: string) {
    if (!question.trim() || pending) return
    reveal(undefined)
    busy({ id, text: question })
    fail(null)
    edit((prev) => ({ ...prev, [id]: '' }))
    try {
      const answer: Answer = live
        ? date
          ? await api('marketing/search', { date })
          : await api('assistant/workspace', {
              question,
              thread: local?.id,
              history: turns.slice(-3),
            })
        : await ask(question, b, turns)
      if (answer.checked) void refresh()
      if (
        list.current?.dataset.scope === String(id) &&
        answer.text.length > 1 &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        reveal(answer)
      set((prev) => ({ ...prev, [id]: [...turns, { question, answer }] }))
    } catch {
      fail(id)
      edit((prev) => ({ ...prev, [id]: prev[id] || question }))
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
        if (
          !sender &&
          e.key === 'Escape' &&
          !(e.target as HTMLElement).closest('.mailModal')
        ) {
          e.nativeEvent.stopImmediatePropagation()
          toggle(false)
        }
      }}
    >
      {sender && (
        <SenderRule
          email={sender}
          thread={local?.id}
          once
          close={() => chooseSender('')}
        />
      )}
      {open ? (
        <div
          className={'chatWindow' + (live ? ' workspaceChat' : '')}
          role="dialog"
          aria-label="Bucko Chat"
        >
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
            {revealing && (
              <button
                className="icon"
                title="Antwort sofort anzeigen"
                aria-label="Antwort sofort anzeigen"
                onClick={finish}
              >
                <ChevronsRight />
              </button>
            )}
            <button
              className="icon"
              title="Verlauf leeren"
              disabled={!!pending || !turns.length}
              onClick={() => {
                reveal(undefined)
                set({ ...chats, [id]: [] })
              }}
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
          {live ? (
            <div className="chatScope flex">
              <button aria-pressed={!local} onClick={() => scope(undefined)}>
                Gesamter Workspace
              </button>
              {focused && (
                <button
                  aria-pressed={!!local}
                  title={focused.messages.at(-1)?.subject}
                  onClick={() => scope(focused.id)}
                >
                  Dieser Verlauf
                </button>
              )}
            </div>
          ) : (
            <div className="chatContext">
              {b ? b.name + ' · ' + b.subject : 'Konzertkalender'}
            </div>
          )}
          <div
            className="chatList"
            data-scope={id}
            ref={list}
            aria-live="polite"
          >
            {!turns.length && !pending && (
              <>
                <h3>
                  {live
                    ? local
                      ? 'Was möchtest du zu diesem Verlauf wissen?'
                      : 'Was möchtest du recherchieren?'
                    : b
                      ? 'Was möchtest du über ' + b.name + ' wissen?'
                      : 'Wie kann ich bei der Planung helfen?'}
                </h3>
                {(live
                  ? local
                    ? [
                        'Mail zusammenfassen',
                        'Was ist noch offen?',
                        'Schlag mir eine Antwort auf die letzte Mail vor.',
                        'Gibt es eine beidseitige Zusage?',
                      ]
                    : [
                        'Welche Bands suchen einen Support-Slot?',
                        'Welche Konzerte sind demnächst bestätigt?',
                        'Welche Anfragen warten auf eine Antwort?',
                      ]
                  : b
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
                      ? 'Frag nach Mails, Bands oder Terminen. Du kannst Entwürfe öffnen und Mails nach Absender in den Papierkorb verschieben. Vor dem Verschieben bestätigst du die Auswahl. Für KI-Antworten gehen Frage, kurzer Verlauf, Booking-Wissen, Regeln und passende Auszüge an OpenAI. Es können API-Kosten entstehen.'
                      : 'Beim Senden gehen deine Frage, der Chatverlauf und ' +
                        (b
                          ? 'die angezeigte Mail mit Booking-Daten'
                          : 'die Kalendereinträge') +
                        ' an OpenAI.'
                    : 'Lokale Demo mit Textregeln und Vorlagen. Kein API-Aufruf.'}
                </p>
              </>
            )}
            {turns.map(({ question, answer }, i) => {
              const typing = answer === revealing
              const content = typing ? (
                <RevealingText text={answer.text} finish={finish} />
              ) : (
                answer.text
              )
              return (
                <div key={i}>
                  <p className="bubble">{question}</p>
                  {answer.draft ? (
                    <DraftText text={answer.text}>{content}</DraftText>
                  ) : (
                    <p>{content}</p>
                  )}
                  {answer.draft && !typing && (
                    <ChatDesign
                      question={question}
                      text={answer.text}
                      compose={compose}
                    />
                  )}
                  {live && !typing && answer.suggestionDate && (
                    <LinkSuggestions date={answer.suggestionDate} />
                  )}
                  {live &&
                    !typing &&
                    answer.publications?.map((p) => (
                      <a
                        key={p.label}
                        className="chatPublication"
                        target="_blank"
                        rel="noopener noreferrer"
                        href={p.url}
                      >
                        {p.label} öffnen ↗
                      </a>
                    ))}
                  {live &&
                    !typing &&
                    answer.checkDate &&
                    i === turns.length - 1 && (
                      <button
                        className="prompt"
                        disabled={!!pending}
                        onClick={() =>
                          send(
                            'Marketinglinks für ' +
                              answer.checkDate +
                              ' jetzt suchen',
                            answer.checkDate,
                          )
                        }
                      >
                        Jetzt öffentlich suchen und ergänzen
                      </button>
                    )}
                  {live &&
                    !typing &&
                    answer.senders?.map((email) => (
                      <button
                        className="prompt"
                        key={email}
                        onClick={() => chooseSender(email)}
                      >
                        {email} · Auswahl prüfen
                      </button>
                    ))}
                  {live && !typing && <EvidenceList answer={answer} />}
                  {!typing &&
                    b &&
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
              )
            })}
            {pending?.id === id && (
              <>
                <p className="bubble">{pending.text}</p>
                <p>
                  {live
                    ? local
                      ? 'Prüfe die Nachrichten …'
                      : /marketing/i.test(pending.text)
                        ? 'Prüfe Marketinglinks …'
                        : 'Durchsuche den Workspace und prüfe Belege …'
                    : 'Analysiere …'}
                </p>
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
            <textarea
              ref={input}
              rows={1}
              title="Enter zum Senden · Umschalt + Enter für eine neue Zeile"
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault()
                  if (!e.repeat) void send(value)
                }
              }}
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

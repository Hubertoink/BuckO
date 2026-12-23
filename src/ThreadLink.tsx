import { useState } from 'react'
import { Dialog } from '@mui/material'
import { Link2, Unlink, Check } from 'lucide-react'
import { loadLetters, useLetters, type Thread } from './Correspondence'
import { api, refresh } from './Workspace'
import { SearchBox, WindowClose } from './shared'
import './threadLink.css'

type Message = Thread['messages'][number]
const date = (m: Message) =>
  new Date(m.stamp).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
const people = (t: Thread) =>
  new Set(
    t.messages
      .flatMap((m) =>
        m.sent
          ? [m.to, ...(m.toList || []), ...(m.otherRecipients || [])]
          : [m.email],
      )
      .filter(Boolean)
      .map((s) => s.trim().toLowerCase()),
  )
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .filter((w) => w.length >= 4)
function choices(source: Thread, threads: Thread[], query: string) {
  const contacts = people(source)
  const tokens = new Set(source.messages.flatMap((m) => words(m.subject)))
  const terms = query.trim().toLowerCase().split(/\s+/)
  return threads
    .filter((t) => t.id !== source.id && !t.trashed)
    .flatMap((t) => {
      const addresses = [...people(t)]
      const contact = addresses.find((a) => contacts.has(a))
      const index = [
        ...addresses,
        ...t.messages.flatMap((m) => [
          m.subject,
          m.sender,
          m.recipientName,
          m.preview,
          date(m),
        ]),
      ]
        .join(' ')
        .toLowerCase()
      if (!terms.every((q) => index.includes(q))) return []
      const common = t.messages.some((m) =>
        words(m.subject).some((w) => tokens.has(w)),
      )
      const last = t.messages.at(-1)!
      return [
        {
          t,
          last,
          contact,
          who: contact || addresses[0] || last.sender,
          score: (contact ? 2 : 0) + (common ? 1 : 0),
        },
      ]
    })
    .sort(
      (a, b) => b.score - a.score || b.last.stamp.localeCompare(a.last.stamp),
    )
}
export function ConnectionButton({
  thread,
  compact = false,
  done,
}: {
  thread: Thread
  compact?: boolean
  done?: () => void
}) {
  const [open, show] = useState(false)
  const label = thread.connections?.length
    ? 'Verbindungen verwalten'
    : 'Mit Verlauf verbinden'
  return (
    <>
      <button
        className={compact ? 'threadInfo' : 'connectShortcut'}
        title={label}
        aria-label={label}
        onClick={() => show(true)}
      >
        <Link2 />
        {!compact && label}
      </button>
      {open && (
        <ThreadLink thread={thread} close={() => show(false)} done={done} />
      )}
    </>
  )
}
export function ThreadLink({
  thread,
  close,
  done,
}: {
  thread: Thread
  close: () => void
  done?: () => void
}) {
  const threads = useLetters((s) => s.threads)
  const [query, search] = useState(''),
    [target, pick] = useState<Thread>(),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const source = thread.messages.at(-1)!
  const candidates = choices(thread, threads, query)
  const [limit, more] = useState(30)
  async function save(edge?: { source: number; target: number }) {
    if (busy || (!edge && !target)) return
    wait(true)
    try {
      const [left, right] = [thread, target!]
        .filter(Boolean)
        .sort((a, b) => a.id - b.id)
      await api(
        'letters/connect',
        edge
          ? { ...edge, disconnect: true }
          : {
              source: left.id,
              target: right.id,
              left: left.messages.map((m) => m.id),
              right: right.messages.map((m) => m.id),
              disconnect: false,
            },
      )
      await loadLetters()
      await refresh()
      close()
      done?.()
    } catch {
      fail(
        'Die Verläufe konnten nicht aktualisiert werden. Öffne die Zuordnung erneut.',
      )
      wait(false)
    }
  }
  return (
    <Dialog
      open
      className="dialog connectDialog"
      maxWidth="sm"
      fullWidth
      onClose={busy ? undefined : close}
      aria-label="Verläufe verbinden"
    >
      <WindowClose
        run={() => {
          if (!busy) close()
        }}
      />
      <div className="form connectForm">
        <h2>Verläufe verbinden</h2>
        <div className="connectSource">
          <strong>{source.subject}</strong>
          <small>
            {date(source)} · {thread.messages.length}{' '}
            {thread.messages.length === 1 ? 'Nachricht' : 'Nachrichten'}
          </small>
        </div>
        {thread.connections?.map((edge) => {
          const ends = [edge.source, edge.target].map((id) =>
            thread.messages.find((m) => m.id === id)!,
          )
          return (
            <div
              key={edge.source + '-' + edge.target}
              className="linkedPair flex"
            >
              <Link2 />
              <div className="grow">
                {ends.map((m) => (
                  <small key={m.id}>
                    {date(m)} · {m.subject}
                  </small>
                ))}
              </div>
              <button type="button" disabled={busy} onClick={() => save(edge)}>
                <Unlink />
                Trennen
              </button>
            </div>
          )
        })}
        <SearchBox
          autoFocus
          value={query}
          change={(s) => {
            search(s)
            pick(undefined)
            more(30)
          }}
          placeholder="Kontakt, Betreff oder Datum suchen"
        />
        <div className="connectChoices">
          {candidates.slice(0, limit).map(({ t, last, contact, who }) => (
            <button
              key={t.id}
              disabled={busy}
              aria-pressed={t.id === target?.id}
              onClick={() => pick(t)}
            >
              <span>
                <b>{last.subject}</b>
                <small>
                  {date(last)} · {t.messages.length}{' '}
                  {t.messages.length === 1 ? 'Mail' : 'Mails'} · {who}
                </small>
                {contact && <em>Gleiche Kontaktadresse</em>}
              </span>
              {target?.id === t.id && <Check />}
            </button>
          ))}
          {!candidates.length && <p>Kein anderer Verlauf gefunden.</p>}
          {candidates.length > limit && (
            <button onClick={() => more(limit + 30)}>Weitere anzeigen</button>
          )}
        </div>
        <p>
          Alle Nachrichten erscheinen gemeinsam in Bucko. Die jüngste
          eingegangene Mail bestimmt den Ordner. Du kannst die Verbindung wieder
          lösen. Postfach und Kalender bleiben unverändert.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="flex bottom">
          <button className="btn" disabled={busy} onClick={close}>
            Abbrechen
          </button>
          <span className="grow" />
          <button
            className="btn primary"
            disabled={!target || busy}
            onClick={() => save()}
          >
            <Link2 />
            Verbinden
          </button>
        </div>
      </div>
    </Dialog>
  )
}

import { useMemo } from 'react'
import { MailOpen } from 'lucide-react'
import { type Slot, useDB } from './data'
import { SourceMail, useLetters } from './Correspondence'
import { eventThreads } from './eventThreads'
import { live } from './mode'

export function useEventMail(slots?: Slot[]) {
  const { artists, events } = useDB()
  const threads = useLetters((s) => s.threads)
  return useMemo(
    () => eventThreads(slots ?? [], artists, events, threads),
    [slots, artists, events, threads],
  )
}

type Matches = ReturnType<typeof eventThreads>
export function EventMail({ matches }: { matches: Matches }) {
  const loaded = useLetters((s) => s.loaded)
  if (!matches.length)
    return (
      <p role="status">
        {live && !loaded
          ? 'E-Mails werden geladen …'
          : 'Keine passenden E-Mail-Verläufe gefunden.'}
      </p>
    )
  return (
    <div className="eventMail">
      {[true, false].map((direct) => {
        const group = matches.filter((m) => m.direct === direct)
        if (!group.length) return null
        return (
          <div key={String(direct)}>
            <h3>{direct ? 'Zum Termin' : 'Weitere Band-Mails'}</h3>
            {!direct && <small>Ohne eindeutigen Terminbezug</small>}
            {group.map(({ thread, bands }) => {
              const m = thread.messages.at(-1)!
              return (
                <SourceMail
                  key={thread.id}
                  thread={thread}
                  source={m.id}
                  history
                >
                  <span className="eventMailMeta flex">
                    <b className="grow">{bands.join(' · ')}</b>
                    <time dateTime={m.stamp}>
                      {new Date(m.stamp).toLocaleDateString('de-DE', {
                        dateStyle: 'short',
                      })}
                    </time>
                    <MailOpen />
                    {thread.messages.length}
                  </span>
                  <strong>{m.subject || 'Ohne Betreff'}</strong>
                  <span className="eventPreview">
                    {m.sent ? 'Du' : m.sender || m.email}
                    {m.preview ? ' · ' + m.preview : ''}
                  </span>
                </SourceMail>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

export function SlotMail({ slot }: { slot: Slot }) {
  const matches = useEventMail([slot])
  if (!matches.length) return null
  return (
    <details className="slotMail">
      <summary>E-Mails · {matches.length}</summary>
      <EventMail matches={matches} />
    </details>
  )
}

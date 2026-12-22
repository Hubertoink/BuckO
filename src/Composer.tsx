import { useRef, useState } from 'react'
import { Popover } from '@mui/material'
import { live } from './mode'
import { Plus, Search, Send, Sparkles, Trash2, Users } from 'lucide-react'
import { pretty, useDB, type Draft, kinds } from './data'
export function Composer({
  draft,
  close,
  toast,
}: {
  draft: Draft
  close: () => void
  toast: (msg: string) => void
}) {
  const { artists, events, saveDraft } = useDB()
  const [d, set] = useState(draft),
    [more, expand] = useState(!!(draft.cc || draft.bcc)),
    [query, search] = useState('')
  const [tool, toggle] = useState(''),
    [target, field] = useState<'to' | 'cc' | 'bcc'>('to')
  const [anchor, show] = useState<HTMLElement | null>(null)
  const [term, filter] = useState('')
  const contacts = artists.filter(
    (x, i) =>
      x.email &&
      artists.findIndex((a) => a.email === x.email) === i &&
      (x.name + ' ' + x.sender + ' ' + x.email)
        .toLowerCase()
        .includes(term.toLowerCase()) &&
      !d[target]
        .toLowerCase()
        .split(',')
        .some((s) => s.trim() === x.email.toLowerCase()),
  )
  function choose(address: string) {
    change({
      [target]: [d[target].trim().replace(/,+$/, ''), address]
        .filter(Boolean)
        .join(', '),
    })
    show(null)
  }
  const input = useRef<HTMLTextAreaElement>(null)
  const b = artists[d.band]
  function change(p: Partial<Draft>) {
    const next = { ...d, ...p }
    set(next)
    saveDraft(next)
  }
  function insert(text: string) {
    const el = input.current!,
      at = el.selectionStart
    change({ body: d.body.slice(0, at) + text + d.body.slice(el.selectionEnd) })
    toggle('')
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(at + text.length, at + text.length)
    })
  }
  const suggestions = artists
    .flatMap((x) => [
      {
        name: x.name + ' · Band',
        text: x.name + ' (' + [...x.bandTags, x.city].join(', ') + ')',
      },
      { name: x.name + ' · E-Mail', text: x.body.split('\n')[2] || x.subject },
      ...x.mailTags.map((text) => ({
        name: x.name + ' · Mail-Genre',
        text,
      })),
      ...(!live
        ? [
            {
              name: x.name + ' · Single',
              text: '„' + x.song + '“ von ' + x.name,
            },
          ]
        : []),
      ...events
        .filter((e) => e.band === x.id)
        .map((e) => ({
          name: x.name + ' · ' + kinds[e.kind],
          text: pretty(e.date) + ', ' + e.time + ' Uhr',
        })),
    ])
    .filter((x) =>
      (x.name + x.text).toLowerCase().includes(query.toLowerCase()),
    )
  const templates = [
    [
      'Verfügbarkeit erfragen',
      'vielen Dank für eure Anfrage! Welche Termine sind bei euch aktuell noch frei?',
    ],
    [
      'Konditionen klären',
      'danke für die Musik! Könnt ihr uns eure Gagenvorstellung und den aktuellen technischen Rider schicken?',
    ],
    [
      'Interesse zeigen',
      'euer Sound passt gut zu unserem Programm. Wir würden gerne die Details mit euch besprechen.',
    ],
  ]
  const open = (name: string) => {
    search('')
    toggle(tool === name ? '' : name)
  }
  return (
    <form
      className="form composer"
      onSubmit={(e) => {
        e.preventDefault()
        if (live) {
          saveDraft(d)
          close()
          toast('Entwurf gespeichert')
          return
        }
        if (
          confirm(
            'Versand an ' +
              d.to +
              ' simulieren? Es wird keine echte E-Mail verschickt.',
          )
        ) {
          saveDraft({ ...d, sent: true })
          close()
          toast('Im lokalen Ordner „Gesendet“ gespeichert')
        }
      }}
    >
      <h2>
        {d.sent
          ? 'Gesendete Nachricht'
          : d.subject.startsWith('Re:')
            ? 'Antworten'
            : 'Neue Nachricht'}
      </h2>
      {(['to', 'cc', 'bcc'] as const).map(
        (f) =>
          (f === 'to' || more) && (
            <div key={f} className="field flex">
              <label htmlFor={f}>{f === 'to' ? 'An' : f.toUpperCase()}</label>
              <input
                id={f}
                type="email"
                multiple
                required={f === 'to'}
                readOnly={d.sent}
                value={d[f]}
                onChange={(e) => change({ [f]: e.target.value })}
              />
              {!d.sent && (
                <button
                  type="button"
                  className="hoverTool"
                  title="Kontakt auswählen"
                  aria-label={
                    'Kontakt auswählen · ' +
                    (f === 'to' ? 'An' : f.toUpperCase())
                  }
                  aria-expanded={!!anchor && target === f}
                  onClick={(e) => {
                    field(f)
                    filter('')
                    show(e.currentTarget.parentElement)
                  }}
                >
                  <Users />
                </button>
              )}
              {f === 'to' && (
                <button type="button" onClick={() => expand(!more)}>
                  Cc / Bcc
                </button>
              )}
            </div>
          ),
      )}
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => show(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{
          paper: {
            className: 'contactMenu',
            style: { width: anchor?.offsetWidth },
          },
        }}
      >
        <div
          className="inserts"
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' ||
              e.key === 'ArrowDown' ||
              e.key === 'ArrowUp'
            ) {
              e.preventDefault()
              const choices = Array.from(
                e.currentTarget.querySelectorAll('input,button'),
              ) as HTMLElement[]
              const index = choices.indexOf(
                document.activeElement as HTMLElement,
              )
              if (e.key === 'Enter') {
                if (index > 0) choices[index].click()
                else if (contacts[0]) choose(contacts[0].email)
              } else
                choices[
                  Math.max(
                    0,
                    Math.min(
                      choices.length - 1,
                      index + (e.key === 'ArrowDown' ? 1 : -1),
                    ),
                  )
                ].focus()
            }
          }}
        >
          <label className="lookup">
            <Search />
            <input
              autoFocus
              placeholder="Kontakt suchen"
              value={term}
              onChange={(e) => filter(e.target.value)}
            />
          </label>
          {contacts.map((x) => (
            <button type="button" key={x.email} onClick={() => choose(x.email)}>
              <strong>
                {x.sender} · {x.name}
              </strong>
              {x.email}
            </button>
          ))}
          {!contacts.length && <p>Keine weiteren Kontakte</p>}
        </div>
      </Popover>
      <div className="field flex">
        <label htmlFor="subject">Betreff</label>
        <input
          id="subject"
          required
          readOnly={d.sent}
          value={d.subject}
          onChange={(e) => change({ subject: e.target.value })}
        />
      </div>
      <textarea
        ref={input}
        aria-label="Nachricht"
        required
        readOnly={d.sent}
        value={d.body}
        onChange={(e) => change({ body: e.target.value })}
        placeholder="Nachricht schreiben …"
      />
      {!d.sent && (
        <>
          <div className="tools flex">
            <button
              type="button"
              aria-label="Kontext einfügen"
              title="Kontext einfügen"
              aria-expanded={tool === 'context'}
              onClick={() => open('context')}
            >
              <Plus />
            </button>
            {!live && (
              <button
                type="button"
                aria-label="Textvorschläge"
                title="Textvorschläge"
                aria-expanded={tool === 'templates'}
                onClick={() => open('templates')}
              >
                <Sparkles />
              </button>
            )}
          </div>
          {tool && (
            <div className="inserts">
              {tool === 'templates' ? (
                templates.map(([name, t]) => (
                  <button
                    type="button"
                    key={name}
                    onClick={() =>
                      insert(
                        (d.body
                          ? ''
                          : 'Hallo ' +
                            (b?.sender.split(' ')[0] ?? 'zusammen') +
                            ',\n\n') +
                          t +
                          '\n\nViele Grüße\nNikolas',
                      )
                    }
                  >
                    <strong>{name}</strong>
                    {t}
                  </button>
                ))
              ) : (
                <>
                  <label className="lookup">
                    <Search />
                    <input
                      autoFocus
                      placeholder="Bands, E-Mails und Termine durchsuchen"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  {suggestions.map((s, i) => (
                    <button
                      type="button"
                      key={i}
                      onClick={() => insert(s.text)}
                    >
                      <strong>{s.name}</strong>
                      {s.text}
                    </button>
                  ))}
                  {!suggestions.length && <p>Keine Ergebnisse</p>}
                </>
              )}
            </div>
          )}
          <div className="flex bottom">
            <button
              className="icon hoverTool"
              title="Entwurf verwerfen"
              type="button"
              onClick={() => {
                if (confirm('Entwurf verwerfen?')) {
                  saveDraft(d, true)
                  close()
                }
              }}
            >
              <Trash2 />
            </button>
            <span className="muted">
              {live ? 'Entwurf · kein Versand' : 'Lokaler Entwurf'}
            </span>
            <span className="grow" />
            <button
              className="icon hoverTool"
              type="submit"
              title={live ? 'Entwurf speichern' : 'Versand simulieren'}
              aria-label={live ? 'Entwurf speichern' : 'Versand simulieren'}
            >
              {live ? '✓' : <Send />}
            </button>
          </div>
        </>
      )}
    </form>
  )
}

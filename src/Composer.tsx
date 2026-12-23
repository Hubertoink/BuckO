import { useRef, useState, useLayoutEffect } from 'react'
import { Popover } from '@mui/material'
import { live } from './mode'
import DOMPurify from 'dompurify'
import { matchArtist } from './Bands'
import { ReplyContext } from './Correspondence'
import { useContacts } from './Contacts'
import { useBandInsert } from './BandInsert'
import {
  Bold,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  Italic,
  Underline,
  List,
  ListOrdered,
  RemoveFormatting,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react'
import {
  pretty,
  useDB,
  type Draft,
  kinds,
  calendarColors,
  dateKey,
  type Band,
  type Slot,
} from './data'
const safeHtml = (value: string) =>
  DOMPurify.sanitize(value, {
    ALLOWED_TAGS: [
      'b',
      'i',
      'strong',
      'em',
      'u',
      'ul',
      'ol',
      'li',
      'div',
      'br',
      'p',
    ],
    ALLOWED_ATTR: [],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  })
function ComposerCalendar({
  band,
  artists,
  events,
}: {
  band: Band
  artists: Band[]
  events: Slot[]
}) {
  const [expanded, toggle] = useState(false)
  const today = dateKey(new Date())
  const dates = events
    .filter((e) => artists[e.band]?.group === band.group && e.date >= today)
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time),
    )
  const next = dates.find((e) => e.kind === 2) ?? dates[0]
  const row = (e: Slot) => {
    const Icon = e.kind === 2 ? CalendarCheck : CalendarDays
    return (
      <span className="composeSlot" key={e.id}>
        <strong style={{ color: calendarColors[e.kind] }}>
          <Icon />
          {kinds[e.kind]}
        </strong>
        <span>
          <time dateTime={e.date}>{pretty(e.date)}</time>
          {e.time && ' · ' + e.time + ' Uhr'}
          {e.role && <span className="muted"> · {e.role}</span>}
        </span>
      </span>
    )
  }
  return (
    <div
      className="composeCalendar"
      role="group"
      aria-label={'Kalender · ' + band.name}
    >
      {!next ? (
        <span className="noSlot flex">
          <CalendarDays />
          Keine anstehenden Termine
        </span>
      ) : dates.length === 1 ? (
        row(next)
      ) : (
        <>
          <button
            type="button"
            className="flex"
            aria-expanded={expanded}
            onClick={() => toggle(!expanded)}
          >
            {row(next)}
            <span className="moreSlots flex">
              +{dates.length - 1}
              <ChevronDown />
            </span>
          </button>
          {expanded && (
            <div className="otherSlots">
              {dates.filter((e) => e !== next).map(row)}
            </div>
          )}
        </>
      )}
    </div>
  )
}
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
  const { contacts: all } = useContacts()
  const [typing, complete] = useState(false),
    [cursor, highlight] = useState(0)
  const fragment = d[target].split(',').at(-1)?.trim() || ''
  const contacts = all.filter(
    (x) =>
      (x.name + ' ' + x.sender + ' ' + x.email)
        .toLowerCase()
        .includes((typing ? fragment : term).toLowerCase()) &&
      !d[target]
        .toLowerCase()
        .split(',')
        .some((s) => s.trim() === x.email.toLowerCase()),
  )
  function choose(address: string, replace = false) {
    const parts = d[target].split(',').map((p) => p.trim())
    if (replace || !parts.at(-1)?.includes('@')) parts.pop()
    change({ [target]: [...parts, address].filter(Boolean).join(', ') })
    show(null)
    complete(false)
  }
  const input = useRef<HTMLDivElement>(null)
  const selection = useRef<Range | null>(null)
  useLayoutEffect(() => {
    const el = input.current!
    if (draft.html) el.innerHTML = safeHtml(draft.html)
    else el.textContent = draft.body
  }, [draft.id])
  function remember() {
    const s = window.getSelection()
    if (s?.rangeCount && input.current?.contains(s.anchorNode))
      selection.current = s.getRangeAt(0).cloneRange()
  }
  function capture() {
    const el = input.current!
    change({ body: el.innerText, html: safeHtml(el.innerHTML) })
    remember()
  }
  function format(cmd: string, value?: string) {
    const el = input.current!,
      s = window.getSelection()
    el.focus()
    if (
      selection.current &&
      el.contains(selection.current.commonAncestorContainer)
    ) {
      s?.removeAllRanges()
      s?.addRange(selection.current)
    }
    document.execCommand(cmd, false, value)
    capture()
  }
  const slash = useBandInsert(input, (range, value) => {
    selection.current = range
    format('insertText', value)
  })
  const b = artists[d.band]
  const recipients = d.to
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  const calendarBand =
    b &&
    !b.deleted &&
    [b.email, b.originalEmail].some(
      (email) => email && recipients.includes(email.toLowerCase()),
    )
      ? b
      : recipients.length === 1
        ? matchArtist(artists, recipients[0])
        : undefined
  const replying =
    !!draft.replyTo || !!(b && !b.manual && draft.subject.startsWith('Re:'))
  function change(p: Partial<Draft>) {
    const next = { ...d, ...p }
    set(next)
    saveDraft(next)
  }
  function insert(text: string) {
    format('insertText', text)
    toggle('')
  }
  const suggestions = artists
    .filter((x) => !x.deleted)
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
          : draft.replySentId
            ? 'Weiterschreiben'
            : replying
              ? 'Antworten'
              : 'Neue Nachricht'}
      </h2>
      {!d.sent && calendarBand && (
        <ComposerCalendar
          key={calendarBand.group}
          band={calendarBand}
          artists={artists}
          events={events}
        />
      )}
      {(['to', 'cc', 'bcc'] as const).map(
        (f) =>
          (f === 'to' || more) && (
            <div key={f} className="field flex">
              <label htmlFor={f}>{f === 'to' ? 'An' : f.toUpperCase()}</label>
              <input
                id={f}
                type="email"
                multiple
                required={!live && f === 'to'}
                autoComplete="off"
                readOnly={d.sent}
                value={d[f]}
                onChange={(e) => {
                  change({ [f]: e.target.value })
                  field(f)
                  complete(true)
                  highlight(0)
                }}
                onBlur={() => complete(false)}
                onKeyDown={(e) => {
                  if (!typing || target !== f || !fragment || !contacts.length)
                    return
                  if (e.key === 'Escape') {
                    complete(false)
                    e.stopPropagation()
                  }
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    highlight((i) =>
                      Math.max(
                        0,
                        Math.min(
                          i + (e.key === 'ArrowDown' ? 1 : -1),
                          Math.min(5, contacts.length - 1),
                        ),
                      ),
                    )
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    choose((contacts[cursor] || contacts[0]).email, true)
                  }
                }}
              />
              {typing && target === f && fragment && contacts.length > 0 && (
                <div className="autocomplete inserts" role="listbox">
                  {contacts.slice(0, 6).map((x, i) => (
                    <button
                      type="button"
                      key={x.email}
                      role="option"
                      aria-selected={cursor === i}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(x.email, true)}
                    >
                      <strong>
                        {x.sender} · {x.name}
                      </strong>
                      {x.email}
                    </button>
                  ))}
                </div>
              )}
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
          required={!live}
          readOnly={d.sent}
          value={d.subject}
          onChange={(e) => change({ subject: e.target.value })}
        />
      </div>
      <div className="writeBox">
        {!d.sent && (
          <div
            className="formatBar flex"
            role="toolbar"
            aria-label="Formatierung"
          >
            {(
              [
                ['bold', 'Fett', Bold],
                ['italic', 'Kursiv', Italic],
                ['underline', 'Unterstrichen', Underline],
                ['insertUnorderedList', 'Aufzählung', List],
                ['insertOrderedList', 'Nummerierung', ListOrdered],
                ['removeFormat', 'Formatierung entfernen', RemoveFormatting],
              ] as const
            ).map(([cmd, title, Glyph]) => (
              <button
                type="button"
                key={cmd}
                className="icon"
                title={title}
                aria-label={title}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => format(cmd)}
              >
                <Glyph />
              </button>
            ))}
            <span className="grow" />
            <span className="slashTip">
              <kbd>/</kbd> Band einfügen
            </span>
          </div>
        )}
        {slash.popup}
        <div
          ref={input}
          className="writeBody"
          role="textbox"
          aria-multiline
          aria-label="Nachricht"
          contentEditable={!d.sent}
          aria-autocomplete="list"
          aria-activedescendant={slash.active}
          aria-controls={slash.popup ? 'bandChoices' : undefined}
          onInput={() => {
            capture()
            slash.read()
          }}
          onKeyDown={slash.keyDown}
          onMouseUp={() => {
            remember()
            slash.cancel()
          }}
          onKeyUp={remember}
          onBlur={() => {
            remember()
            slash.cancel()
          }}
          onDrop={(e) => e.preventDefault()}
          onPaste={(e) => {
            e.preventDefault()
            document.execCommand(
              'insertText',
              false,
              e.clipboardData.getData('text/plain'),
            )
          }}
        />
      </div>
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
          {replying && <ReplyContext draft={draft} band={b} />}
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

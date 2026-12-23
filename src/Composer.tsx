import { DesignInsert } from './DesignInsert'
import { unresolved } from './mailDesign'
import { PanelsTopLeft } from 'lucide-react'
import { SearchBox } from './shared'
import { useRef, useState, useLayoutEffect } from 'react'
import { Popover } from '@mui/material'
import { live } from './mode'
import { safeHtml, useDraftImages } from './draftImages'
import { matchArtist } from './Bands'
import { ReplyContext } from './Correspondence'
import { useContacts } from './Contacts'
import { useBandInsert, bandFields } from './BandInsert'
import { useLetters } from './Correspondence'
import { linkEditor } from './editorLinks'
import { DiscardDraft } from './MailDecision'
import { useServer } from './Workspace'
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
  imageBusy,
  active,
  busy,
  send,
  draft,
  close,
  toast,
}: {
  imageBusy: (id: string, uploading: boolean) => void
  active: boolean
  busy: boolean
  send: (draft: Draft, form: HTMLFormElement) => void
  draft: Draft
  close: () => void
  toast: (msg: string) => void
}) {
  const { artists, events, saveDraft } = useDB()
  const smtp = useServer((s) => s.config?.smtpHost)
  const catalog = useLetters()
  const [discard, askDiscard] = useState(false)
  const [notice, inform] = useState('')
  const images = useDraftImages(draft.id, inform)
  const uploading = images.pending > 0
  useLayoutEffect(() => {
    if (!uploading) return
    imageBusy(draft.id, true)
    return () => imageBusy(draft.id, false)
  }, [draft.id, uploading, imageBusy])
  const linkTimer = useRef<number>(undefined)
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
    if (draft.html) el.innerHTML = safeHtml(draft.html, draft.id)
    else el.textContent = draft.body
    linkEditor(el)
    if (el.querySelector('[data-block="signature"]') && el.firstChild) {
      const range = document.createRange()
      range.setStart(el.firstChild, 0)
      range.collapse(true)
      selection.current = range
    }
    return () => window.clearTimeout(linkTimer.current)
  }, [draft.id])
  useLayoutEffect(() => {
    if (!active) return
    const editor = input.current!
    const frame = requestAnimationFrame(() => {
      if (draft.sent) return
      if (!d.to)
        editor
          .closest('form')
          ?.querySelector<HTMLInputElement>('#to')
          ?.focus({ preventScroll: true })
      else {
        editor.focus({ preventScroll: true })
        const s = window.getSelection()
        if (
          s &&
          selection.current &&
          editor.contains(selection.current.commonAncestorContainer)
        ) {
          s.removeAllRanges()
          s.addRange(selection.current)
        }
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [active])
  function remember() {
    const s = window.getSelection()
    if (s?.rangeCount && input.current?.contains(s.anchorNode))
      selection.current = s.getRangeAt(0).cloneRange()
  }
  function capture(links = false) {
    const el = input.current!
    if (links) linkEditor(el)
    const next = change({ body: el.innerText, html: images.html(el) })
    remember()
    return next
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
    } else if (s) {
      const end = document.createRange()
      end.selectNodeContents(el)
      end.collapse(false)
      s.removeAllRanges()
      s.addRange(end)
    }
    document.execCommand(cmd, false, value)
    capture(true)
  }
  const [design, setDesign] = useState<string>()
  const trigger = useRef<HTMLButtonElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const designRange = useRef<Range | null>(null)
  function designAction(key: string, range: Range | null) {
    designRange.current = range?.cloneRange() ?? null
    if (!key) designRange.current?.collapse(false)
    if (key === 'bild') return pickImage()
    if (key === 'linie')
      return insertDesign(
        '<div data-block="line" data-tone="iris"><br></div>',
        false,
        '',
      )
    setDesign(key)
  }
  function pickImage() {
    setDesign(undefined)
    picker.current?.click()
  }
  function position() {
    const el = input.current!
    const range = designRange.current
    if (range && el.contains(range.commonAncestorContainer)) return range
    const end = document.createRange()
    const signature = el.querySelector('[data-block="signature"]')
    end.selectNodeContents(el)
    if (signature) end.setEndBefore(signature)
    end.collapse(false)
    return end
  }
  function insertDesign(value: string, signature: boolean, subject: string) {
    setDesign(undefined)
    const el = input.current!
    const range = position()
    const fragment = document.createElement('template')
    fragment.innerHTML = safeHtml(value, d.id)
    const last = fragment.content.lastChild
    if (signature) {
      if (!range.collapsed) range.deleteContents()
      el.querySelectorAll('[data-block="signature"]').forEach((node) =>
        node.remove(),
      )
      if (!el.childNodes.length) el.innerHTML = '<div><br></div>'
      el.append(fragment.content)
      range.selectNodeContents(el.firstChild!)
      range.collapse(true)
    } else if (last) {
      range.deleteContents()
      // Split an existing block at the caret so a new block never inherits a banner or link.
      let parent: Node | null = range.startContainer
      while (parent && parent !== el && parent.parentNode !== el)
        parent = parent.parentNode
      if (parent instanceof HTMLElement && parent !== el) {
        if (parent.dataset.block === 'signature') range.setStartBefore(parent)
        else {
          const tail = range.cloneRange()
          tail.setEnd(parent, parent.childNodes.length)
          const after = parent.cloneNode(false) as HTMLElement
          after.append(tail.extractContents())
          if (after.textContent || after.querySelector('img'))
            parent.after(after)
          range.setStartAfter(parent)
          if (!parent.textContent && !parent.querySelector('img'))
            parent.remove()
        }
        range.collapse(true)
      }
      range.insertNode(fragment.content)
      range.setStartAfter(last)
      range.collapse(true)
    }
    el.focus()
    const sel = getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    const next = capture(true)
    if (!next.subject.trim() && subject) change({ ...next, subject })
    inform(
      signature
        ? value
          ? 'Signatur eingefügt'
          : 'Signatur entfernt'
        : 'Eingefügt',
    )
  }
  const slash = useBandInsert(
    input,
    (range, value) => {
      selection.current = range
      format('insertText', value)
    },
    designAction,
  )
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
    inform('')
    const next = { ...d, ...p }
    set(next)
    saveDraft(next)
    return next
  }
  function insert(text: string, label = 'Text') {
    format('insertText', text)
    toggle('')
    inform(label + ' eingefügt')
    requestAnimationFrame(() => {
      const el = input.current
      const range = selection.current
      if (!el || !range) return
      const pos = range.getBoundingClientRect(),
        box = el.getBoundingClientRect()
      if (pos.top < box.top || pos.bottom > box.bottom)
        el.scrollTop += pos.top - box.top - box.height / 2
      el.scrollIntoView({ block: 'nearest' })
    })
  }
  const suggestions =
    tool !== 'context'
      ? []
      : artists
          .filter((x) => !x.deleted && x.id === x.group)
          .flatMap((x) => [
            {
              name: x.name + ' · Band',
              text: [x.name, ...x.bandTags, x.city].filter(Boolean).join(' · '),
            },
            ...bandFields(x, artists, catalog)
              .filter((item) => item.value && item.title !== 'Bandname')
              .map((item) => ({
                name: x.name + ' · ' + item.title,
                text: item.value!,
              })),
            ...events
              .filter((e) => e.band === x.id)
              .map((e) => ({
                name: x.name + ' · ' + kinds[e.kind],
                text: pretty(e.date) + ', ' + e.time + ' Uhr',
              })),
            ...(!live
              ? [
                  {
                    name: x.name + ' · Single',
                    text: '„' + x.song + '“ von ' + x.name,
                  },
                ]
              : []),
            {
              name: x.name + ' · Mailauszug',
              text: x.body.split('\n')[2] || x.subject,
            },
            ...x.mailTags.map((text) => ({
              name: x.name + ' · Mail-Genre',
              text,
            })),
          ])
          .filter(
            (x) =>
              x.text?.trim() &&
              (x.name + ' ' + x.text)
                .toLowerCase()
                .includes(query.trim().toLowerCase()),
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
      inert={busy}
      onSubmit={(e) => e.preventDefault()}
    >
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
              <label htmlFor={active ? f : undefined}>
                {f === 'to' ? 'An' : f.toUpperCase()}
              </label>
              <input
                id={active ? f : undefined}
                type="email"
                multiple
                required={f === 'to'}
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
            if ((e.target as Element).closest('.clearSearch')) return
            if (
              e.key === 'Enter' ||
              e.key === 'ArrowDown' ||
              e.key === 'ArrowUp'
            ) {
              e.preventDefault()
              const choices = Array.from(
                e.currentTarget.querySelectorAll('input,:scope > button'),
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
          <SearchBox
            autoFocus
            placeholder="Kontakt suchen"
            value={term}
            change={filter}
          />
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
        <label htmlFor={active ? 'subject' : undefined}>Betreff</label>
        <input
          id={active ? 'subject' : undefined}
          required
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
              <kbd>/</kbd> Einfügen
            </span>
            <button
              type="button"
              className="icon"
              aria-label="Mail-Design einfügen"
              title="Mail-Design einfügen"
              ref={trigger}
              onMouseDown={(e) => {
                remember()
                e.preventDefault()
              }}
              onClick={() => designAction('', selection.current)}
            >
              <PanelsTopLeft />
            </button>
            <input
              hidden
              ref={picker}
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                const range = position()
                input.current!.focus()
                const s = getSelection()
                s?.removeAllRanges()
                s?.addRange(range)
                const dt = new DataTransfer()
                dt.items.add(file)
                input.current!.dispatchEvent(
                  new ClipboardEvent('paste', {
                    bubbles: true,
                    cancelable: true,
                    clipboardData: dt,
                  }),
                )
              }}
            />
            {design !== undefined && trigger.current && active && (
              <DesignInsert
                initial={design}
                anchor={trigger.current}
                band={calendarBand}
                close={() => setDesign(undefined)}
                image={pickImage}
                done={insertDesign}
              />
            )}
          </div>
        )}
        {active && slash.popup}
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
          onInput={(e) => {
            window.clearTimeout(linkTimer.current)
            capture()
            slash.read()
            if (!(e.nativeEvent as InputEvent).isComposing) {
              const editor = e.currentTarget
              linkTimer.current = window.setTimeout(() => {
                if (
                  document.activeElement === editor &&
                  window.getSelection()?.isCollapsed
                ) {
                  const before = editor.innerHTML
                  linkEditor(editor)
                  if (editor.innerHTML !== before) capture()
                }
              }, 450)
            }
          }}
          onClick={(e) => {
            const a = (e.target as Element).closest('a')
            if (!a) return
            e.preventDefault()
            if (e.ctrlKey || e.metaKey)
              window.open(a.href, '_blank', 'noopener,noreferrer')
          }}
          onKeyDown={slash.keyDown}
          onMouseUp={() => {
            remember()
            slash.cancel()
          }}
          onKeyUp={remember}
          onBlur={() => {
            window.clearTimeout(linkTimer.current)
            const el = input.current
            if (el && !d.sent) {
              const before = el.innerHTML
              linkEditor(el)
              if (el.innerHTML !== before) capture()
            }
            remember()
            slash.cancel()
          }}
          onDrop={(e) => e.preventDefault()}
          onPaste={(e) => {
            e.preventDefault()
            if (d.sent || busy || images.paste(e)) return
            document.execCommand(
              'insertText',
              false,
              e.clipboardData.getData('text/plain'),
            )
            capture(true)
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
              <Plus /> <span>Einfügen</span>
            </button>
            {images.pending ? (
              <small role="status">Bild wird gespeichert …</small>
            ) : (
              notice && <small role="status">{notice}</small>
            )}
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
                  <small>
                    Wähle einen Eintrag, um den angezeigten Text an der
                    Schreibposition einzufügen.
                  </small>
                  <SearchBox
                    autoFocus
                    placeholder="Bands, E-Mails und Termine durchsuchen"
                    value={query}
                    change={search}
                  />
                  {suggestions.map((s, i) => (
                    <button
                      type="button"
                      key={i}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insert(s.text, s.name)}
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
          {unresolved(d.subject + ' ' + d.body).length > 0 && (
            <div className="mdMissing" role="status">
              Bitte ergänzen ·{' '}
              {unresolved(d.subject + ' ' + d.body).join(' · ')}
            </div>
          )}
          <div className="flex bottom">
            <button
              className="icon hoverTool"
              title="Entwurf verwerfen"
              type="button"
              aria-label="Entwurf verwerfen"
              onClick={() => askDiscard(true)}
            >
              <Trash2 />
            </button>
            <span className="grow" />
            {live && (
              <button
                className="btn saveDraft"
                disabled={uploading}
                type="button"
                onClick={() => {
                  capture(true)
                  close()
                  toast('Entwurf gespeichert')
                }}
              >
                Entwurf speichern
              </button>
            )}
            <button
              type="button"
              className="btn primary"
              disabled={busy || uploading || (live && !smtp)}
              onClick={(event) => {
                const form = event.currentTarget.form!
                if (!active || busy || discard || !form.reportValidity()) return
                const editor = input.current!
                if (!editor.innerText.trim() && !editor.querySelector('img')) {
                  inform('Bitte eine Nachricht eingeben.')
                  editor.focus()
                  return
                }
                const current = capture(true)
                if (
                  editor.querySelectorAll('img').length !==
                  (current.html?.match(/<img /g)?.length ?? 0)
                ) {
                  inform(
                    'Ein Bild fehlt. Bitte entferne es und füge es erneut ein.',
                  )
                  return
                }
                if (unresolved(current.subject + ' ' + current.body).length) {
                  inform('Bitte offene Platzhalter ergänzen.')
                  return
                }
                send(current, form)
              }}
              title={
                live && !smtp
                  ? 'STRATO-Postfach im Workspace verbinden'
                  : undefined
              }
            >
              <Send />
              {busy
                ? 'Wird gesendet …'
                : live
                  ? 'Senden'
                  : 'Versand simulieren'}
            </button>
          </div>
        </>
      )}
      {discard && (
        <DiscardDraft
          draft={d}
          cancel={() => askDiscard(false)}
          done={() => {
            close()
            toast('Entwurf verworfen')
          }}
        />
      )}
    </form>
  )
}

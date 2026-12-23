import { useState } from 'react'
import { Popover } from '@mui/material'
import {
  ArrowLeft,
  ChevronRight,
  FileText,
  PenLine,
  Link2,
  Minus,
  CalendarDays,
  Image,
} from 'lucide-react'
import { useDB, pretty, today, kinds, type Draft, type Band } from './data'
import { usePromotions } from './Marketing'
import { safeHtml } from './draftImages'
import {
  artistDates,
  context,
  defaultSignature,
  defaults,
  renderBlocks,
  block,
  createDesign,
  esc,
  urlOf,
  type Design,
} from './mailDesign'

export function withSignature(d: Draft) {
  const { artists, events, drafts, mailDesign = defaults } = useDB.getState()
  if (d.sent || d.html || drafts.some((x) => x.id === d.id)) return d
  const sig = defaultSignature(
    mailDesign,
    !!d.replyTo || /^Re:/i.test(d.subject),
  )
  if (!sig) return d
  const ctx = context(artists[d.band], undefined, artists, events, {})
  return {
    ...d,
    html:
      '<div>' +
      (esc(d.body).replaceAll('\n', '<br>') || '<br>') +
      '</div>' +
      safeHtml(renderBlocks(sig, ctx), d.id),
  }
}

const actions = {
  vorlage: ['Vorlage', FileText],
  signatur: ['Signatur', PenLine],
  termin: ['Konzertkarte', CalendarDays],
  button: ['Button', Link2],
  linie: ['Trennlinie', Minus],
  bild: ['Bild', Image],
} as const
export function DesignInsert({
  anchor,
  initial,
  band,
  done,
  close,
  image,
}: {
  anchor: HTMLElement
  initial: string
  band?: Band
  done: (html: string, signature: boolean, subject: string) => void
  close: () => void
  image: () => void
}) {
  const { artists, events, mailDesign = defaults } = useDB()
  const [page, show] = useState(initial)
  const [label, setLabel] = useState('')
  const [address, setAddress] = useState('')
  const { links } = usePromotions()
  const slots = artistDates(band, artists, events)
  const [slotId, pick] = useState(
    slots.find((e) => e.date >= today && e.kind === 2)?.id || slots[0]?.id,
  )
  const slot = slots.find((e) => e.id === slotId)
  function insert(doc: Design, event = band ? slot : undefined) {
    const ctx = context(
      band ?? (event && artists[event.band]),
      event,
      artists,
      events,
      links,
    )
    done(renderBlocks(doc, ctx), doc.signature, ctx.fill(doc.subject))
  }
  function open(key: string) {
    if (key === 'bild') return image()
    if (key === 'linie')
      return insert(createDesign(false, '', '', block('line')))
    show(key)
  }
  const templates = mailDesign.items.filter(
    (t) => t.signature === (page === 'signatur'),
  )
  return (
    <Popover
      open
      anchorEl={anchor}
      onClose={close}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      disableRestoreFocus
    >
      <div className="mdInsert">
        <div className="flex">
          {page && (
            <button
              type="button"
              className="icon"
              aria-label="Zurück"
              onClick={() => show('')}
            >
              <ArrowLeft />
            </button>
          )}
          <strong>
            {actions[page as keyof typeof actions]?.[0] ?? 'Mail-Design'}
          </strong>
        </div>
        {!page &&
          Object.entries(actions).map(([key, [name, Glyph]]) => (
            <button
              type="button"
              className="flex"
              key={key}
              onClick={() => open(key)}
            >
              <Glyph />
              <span className="grow">{name}</span>
              <ChevronRight />
            </button>
          ))}
        {page === 'vorlage' && band && slots.length > 0 && (
          <select
            aria-label="Auftritt"
            value={slotId}
            onChange={(e) => pick(e.target.value)}
          >
            {slots.map((e) => (
              <option key={e.id} value={e.id}>
                {pretty(e.date)} · {kinds[e.kind]}
              </option>
            ))}
          </select>
        )}
        {(page === 'vorlage' || page === 'signatur') && (
          <>
            {templates.map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() => insert(t, band ? slot : undefined)}
              >
                {t.name || 'Ohne Titel'}
              </button>
            ))}
            {!templates.length && (
              <small>Im Bereich Mail-Design anlegen.</small>
            )}
            {page === 'signatur' && (
              <button type="button" onClick={() => done('', true, '')}>
                Ohne Signatur
              </button>
            )}
          </>
        )}
        {page === 'termin' &&
          (slots.length ? (
            slots.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() =>
                  insert(createDesign(false, '', '', block('event')), e)
                }
              >
                {artists[e.band].name} · {pretty(e.date)} · {kinds[e.kind]}
              </button>
            ))
          ) : (
            <small>Keine Auftritte vorhanden.</small>
          ))}
        {page === 'button' && (
          <>
            <input
              autoFocus
              aria-label="Buttontext"
              placeholder="Buttontext"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <input
              type="url"
              aria-label="Zieladresse"
              placeholder="https://…"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <button
              type="button"
              className="btn primary"
              disabled={!label.trim() || !urlOf(address)}
              onClick={() =>
                insert(
                  createDesign(false, '', '', {
                    kind: 'button',
                    text: label,
                    url: address,
                  }),
                )
              }
            >
              Button einfügen
            </button>
          </>
        )}
      </div>
    </Popover>
  )
}

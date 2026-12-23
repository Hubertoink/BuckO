import { useState } from 'react'
import { Dialog } from '@mui/material'
import { MailPlus } from 'lucide-react'
import { useDB, emptyDraft, pretty, today, kinds, type Draft } from './data'
import { usePromotions } from './Marketing'
import { WindowClose } from './shared'
import {
  artistDates,
  context,
  defaultSignature,
  defaults,
  renderBlocks,
  block,
  createDesign,
  type Design,
  type Context,
} from './mailDesign'
import { safeHtml } from './draftImages'

export type Compose = (d: Draft) => void
export function useAudience(initial?: number) {
  const { artists, events } = useDB()
  const { links } = usePromotions()
  const [selected, select] = useState(initial ?? -1)
  const [date, setDate] = useState('')
  const choices = artists
    .filter((b) => !b.deleted && b.group === b.id)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
  const band = choices.find((b) => b.id === selected)
  const slots = band ? artistDates(band, artists, events) : []
  const slot =
    slots.find((e) => e.id === date) ??
    slots.find((e) => e.date >= today && e.kind === 2) ??
    slots[0]
  const ctx = context(band, slot, artists, events, links)
  const fields = (
    <div className="mdAudience">
      <select
        aria-label="Band für die Vorlage"
        value={band?.id ?? -1}
        onChange={(e) => {
          select(Number(e.target.value))
          setDate('')
        }}
      >
        <option value={-1}>Band auswählen …</option>
        {choices.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      {band && (
        <select
          aria-label="Auftritt für die Vorlage"
          disabled={!slots.length}
          value={slot?.id ?? ''}
          onChange={(e) => setDate(e.target.value)}
        >
          {!slots.length && <option value="">Kein Auftritt</option>}
          {slots.map((s) => (
            <option key={s.id} value={s.id}>
              {pretty(s.date)} · {s.time} · {kinds[s.kind]}
            </option>
          ))}
        </select>
      )}
    </div>
  )
  return { ctx, fields, band, slot }
}

export function designedBody(doc: Design, ctx: Context) {
  const lib = useDB.getState().mailDesign ?? defaults
  const sig = !doc.signature && defaultSignature(lib, false)
  return (
    (doc.signature ? '<div><br></div>' : '') +
    renderBlocks(doc, ctx) +
    (sig ? renderBlocks(sig, ctx) : '')
  )
}
export function designDraft(
  doc: Design,
  { ctx, band }: ReturnType<typeof useAudience>,
) {
  const draft = emptyDraft(band?.id)
  draft.html = safeHtml(designedBody(doc, ctx), draft.id)
  draft.subject = ctx.fill(doc.subject)
  draft.to = band?.email ?? ''
  const el = document.createElement('template')
  el.innerHTML = draft.html.replace(/<br>|<\/div>/g, '\n$&')
  draft.body = el.content.textContent?.trim() ?? ''
  useDB.getState().saveDraft(draft)
  return draft
}

export function ChatDesign({
  question,
  text,
  compose,
}: {
  question: string
  text: string
  compose: Compose
}) {
  const { artists, mailDesign = defaults } = useDB()
  const q = question.toLowerCase()
  const named = artists.filter(
    (b) =>
      !b.deleted &&
      b.id === b.group &&
      b.name.length > 2 &&
      (' ' + q.replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ').includes(
        ' ' + b.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ',
      ),
  )
  const templates = mailDesign.items.filter((t) => !t.signature)
  const [open, show] = useState(false)
  const [id, select] = useState(
    () =>
      templates.find((t) => t.name && q.includes(t.name.toLowerCase()))?.id ??
      (/veranstaltungs?vorlage|infovorlage/i.test(question) ? 'info' : ''),
  )
  const audience = useAudience(named.length === 1 ? named[0].id : undefined)
  const doc =
    templates.find((t) => t.id === id) ??
    createDesign(false, 'Vorschlag', 'plain')
  const parts = [...doc.blocks]
  const index = parts.findIndex((b) => b.kind === 'text')
  parts.splice(index < 0 ? 0 : index, index < 0 ? 0 : 1, block('text', text))
  const draft = { ...doc, blocks: parts }
  return (
    <>
      <button className="mdChat flex" onClick={() => show(true)}>
        <MailPlus /> Als Entwurf öffnen
      </button>
      <Dialog
        open={open}
        onClose={() => show(false)}
        fullWidth
        maxWidth="sm"
        className="dialog mdModal"
        aria-label="KI-Vorschlag übernehmen"
      >
        <WindowClose run={() => show(false)} />
        <h2>KI-Vorschlag übernehmen</h2>
        <select
          aria-label="Vorlage für KI-Vorschlag"
          value={id}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Ohne Vorlage</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {audience.fields}
        <div
          className="mdPaper"
          dangerouslySetInnerHTML={{
            __html: safeHtml(designedBody(draft, audience.ctx), ''),
          }}
        />
        <button
          className="btn primary"
          onClick={() => {
            show(false)
            compose(designDraft(draft, audience))
          }}
        >
          Entwurf öffnen
        </button>
      </Dialog>
    </>
  )
}

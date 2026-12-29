import { useState } from 'react'
import { Dialog } from '@mui/material'
import { WindowClose } from './shared'
import { Sparkles } from 'lucide-react'
import { useDB, type Band } from './data'
import { SourceMail, useLetters } from './Correspondence'
import { api, useServer } from './Workspace'

export type Application = {
  id: number
  text: string
  forwarded: boolean
  files: { name: string; part: number; size: number }[]
  material: { label: string; url: string; suggestion?: string; web?: boolean }[]
}
export type Draft = NonNullable<Band['press']>

export function PressEditor({
  b,
  initial,
  close,
}: {
  b: Band
  initial: Draft
  close: () => void
}) {
  const patch = useDB((s) => s.patch)
  const configured = useServer(
    (s) => s.config?.configured && s.config?.epk?.summary !== false,
  )
  const [draft, edit] = useState(initial)
  const [busy, wait] = useState('')
  const [error, warn] = useState('')
  const path = 'research/' + b.group
  async function summarize(d: Draft) {
    warn('')
    wait('Bandinfos werden zusammengefasst …')
    try {
      const { text } = await api(path, { action: 'summary', text: d.text })
      edit({ ...d, summary: text })
    } catch {
      warn(
        'Keine eindeutige Zusammenfassung verfügbar. Bitte prüfe die Quelle.',
      )
    } finally {
      wait('')
    }
  }
  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      className="dialog"
      onClose={busy ? undefined : close}
    >
      <WindowClose run={close} />
      <div className="form pressKit">
        <h2>Bandinfo bearbeiten</h2>
        <div className="pressEditor">
          <strong>{draft.source}</strong>
          <textarea
            disabled={!!busy}
            aria-label="Pressetext"
            value={draft.text}
            maxLength={20000}
            onChange={(e) =>
              edit({ ...draft, text: e.target.value, summary: undefined })
            }
          />
          {configured && (
            <button
              disabled={!!busy || !draft.text.trim()}
              onClick={() => summarize(draft)}
            >
              <Sparkles /> Kurzprofil erstellen · OpenAI
            </button>
          )}
          {draft.summary !== undefined && (
            <textarea
              aria-label="Kurzprofil"
              disabled={!!busy}
              value={draft.summary}
              maxLength={3000}
              onChange={(e) => edit({ ...draft, summary: e.target.value })}
            />
          )}
          <div className="flex">
            <button
              className="btn primary"
              disabled={!!busy || !draft.text.trim()}
              onClick={() => {
                patch(b.id, { press: draft }, 'Pressetext übernommen')
                close()
                warn('')
              }}
            >
              {b.press ? 'Bandinfo ersetzen' : 'Bandinfo übernehmen'}
            </button>
            <button disabled={!!busy} onClick={close}>
              Abbrechen
            </button>
          </div>
        </div>
        {(busy || error) && <small role="status">{busy || error}</small>}
      </div>
    </Dialog>
  )
}

export function PressSources({
  items,
  b,
  review,
}: {
  items: Application[]
  b: Band
  review: (d: Draft) => void
}) {
  const cat = useLetters()
  const texts = items.filter(
    (a, i) =>
      a.text &&
      items.findIndex((other) => other.text.trim() === a.text.trim()) === i,
  )
  if (!texts.length && !b.press) return null
  return (
    <div className="pressKit">
      {b.press && (
        <details>
          <summary>Pressetext · {b.press.source}</summary>
          <p>{b.press.text}</p>
          <button onClick={() => review(b.press!)}>Bearbeiten</button>
        </details>
      )}
      {texts.map((a) => {
        const entry = cat.byLetter.get(a.id)
        return (
          <details key={a.id}>
            <summary>
              {a.forwarded ? 'Weitergeleitete Bewerbung' : 'Mailtext'}
              {entry &&
                ' · ' +
                  new Date(entry.message.stamp).toLocaleDateString('de-DE')}
            </summary>
            <p>{a.text}</p>
            <div className="flex">
              <button
                onClick={() =>
                  review({ source: 'Bewerbung', text: a.text, mail: a.id })
                }
              >
                Als Bandinfo prüfen
              </button>
              {entry && <SourceMail thread={entry.thread} source={a.id} />}
            </div>
          </details>
        )
      })}
    </div>
  )
}

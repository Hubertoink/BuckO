import { ConnectionButton } from './ThreadLink'
import { WindowClose } from './shared'
import { useState } from 'react'
import { Dialog } from '@mui/material'
import { Sparkles, LoaderCircle } from 'lucide-react'
import { BandForm } from './Bands'
import { SourceMail, type Thread } from './Correspondence'
import { api, useServer } from './Workspace'
import { useDB } from './data'

type Finding = {
  name: string
  city: string
  email: string
  genres: string[]
  sources: { id: number; quote: string }[]
}

export function BandCheck({
  thread,
  compact = false,
}: {
  thread?: Thread
  compact?: boolean
}) {
  const available = useServer((s) => s.config?.configured)
  const [open, show] = useState(false)
  if (!available || !thread || thread.trashed) return null
  return (
    <>
      <button
        className={'checkBand' + (compact ? ' compactCheck' : '')}
        onClick={() => show(true)}
        title="Band im Mailverlauf prüfen"
        aria-label="Band im Verlauf prüfen"
      >
        <Sparkles />
        <span>Band im Verlauf prüfen</span>
      </button>
      <Dialog
        open={open}
        className="dialog bandCheckDialog"
        onClose={() => show(false)}
        fullWidth
        maxWidth="xs"
      >
        {open && (
          <Check key={thread.id} thread={thread} close={() => show(false)} />
        )}
      </Dialog>
    </>
  )
}
function Check({ thread, close }: { thread: Thread; close: () => void }) {
  const { artists, patch } = useDB()
  const [busy, wait] = useState(false),
    [hint, setHint] = useState(''),
    [error, fail] = useState(''),
    [finding, set] = useState<Finding | null>(),
    [create, add] = useState(false)
  const [target, pick] = useState(-1)
  const profiles = artists.filter((b) => !b.deleted && b.id === b.group)
  async function check() {
    if (busy) return
    wait(true)
    fail('')
    set(undefined)
    try {
      const { band }: { band: Finding | null } = await api('band-check', {
        thread: thread.id,
        hint,
      })
      set(band)
      const same = profiles.filter(
        (b) => b.name.toLowerCase() === band?.name.toLowerCase(),
      )
      pick(
        same.find(
          (b) =>
            band?.email && b.email.toLowerCase() === band.email.toLowerCase(),
        )?.id ?? (same.length === 1 ? same[0].id : -1),
      )
    } catch {
      fail(
        'Prüfung fehlgeschlagen. Prüfe den KI-Zugang oder versuche es erneut.',
      )
    } finally {
      wait(false)
    }
  }
  if (create && finding)
    return (
      <BandForm
        close={close}
        initial={{ ...finding, sourceThread: thread.id }}
      />
    )
  const band = profiles.find((b) => b.id === target)
  const city = band && !band.city && !band.cityEdited && finding?.city
  const genres =
    finding?.genres.filter(
      (g) => !band?.bandTags.some((t) => t.toLowerCase() === g.toLowerCase()),
    ) || []
  function apply() {
    if (!band) return add(true)
    patch(
      band.id,
      {
        ...(city ? { city, cityEdited: true } : {}),
        bandTags: [...band.bandTags, ...genres],
      },
      'Bandangaben aus Mailverlauf ergänzt',
    )
    close()
  }
  return (
    <>
      <WindowClose run={close} />
      <div className="form checkForm">
        <h2>Band im Verlauf prüfen</h2>
        <p>{thread.messages.at(-1)?.subject}</p>
        <p>
          Die KI sucht hier nach Bandangaben. Gehört eine weitere Mail dazu,
          kannst du die Verläufe direkt verbinden.
        </p>
        <ConnectionButton thread={thread} done={close} />
        <label>
          Hinweis (optional)
          <textarea
            maxLength={500}
            rows={2}
            placeholder="Zum Beispiel „Schau in der zitierten Bewerbung nach dem Support.“"
            value={hint}
            disabled={busy}
            onChange={(e) => {
              setHint(e.target.value)
              set(undefined)
              fail('')
            }}
          />
        </label>
        <button
          className={'btn full' + (!finding ? ' primary' : '')}
          disabled={busy}
          onClick={check}
        >
          {busy ? <LoaderCircle className="rotateCheck" /> : <Sparkles />}
          {busy
            ? 'Verlauf wird geprüft …'
            : finding === undefined
              ? 'Prüfen'
              : 'Erneut prüfen'}
        </button>
        {error && <p role="alert">{error}</p>}
        {finding === null && (
          <p role="status">
            Keine eindeutige Band gefunden. Gib einen Namen oder eine Textstelle
            als Hinweis an.
          </p>
        )}
        {finding && (
          <>
            <section className="bandFind">
              <strong>{finding.name}</strong>
              <p>
                {[finding.city, ...finding.genres].filter(Boolean).join(' · ')}
              </p>
              {finding.sources.map((s, i) => (
                <div key={i} className="flex">
                  <blockquote>{s.quote}</blockquote>
                  <SourceMail thread={thread} source={s.id} />
                </div>
              ))}
            </section>
            <label>
              Bandprofil
              <select value={target} onChange={(e) => pick(+e.target.value)}>
                <option value={-1}>Neue Band anlegen</option>
                {profiles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            {band && (
              <p>
                {city || genres.length
                  ? 'Ergänzen · ' +
                    [city, ...genres].filter(Boolean).join(' · ')
                  : 'Keine neuen Angaben für dieses Profil.'}{' '}
                Bestehende Angaben bleiben erhalten.
              </p>
            )}
            <div className="flex bottom">
              <button className="btn" onClick={close}>
                Abbrechen
              </button>
              <span className="grow" />
              <button
                className="btn primary"
                disabled={!!band && !city && !genres.length}
                onClick={apply}
              >
                {band ? 'Profil ergänzen' : 'Weiter zur Band'}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}

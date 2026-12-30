import { useState } from 'react'
import { Dialog } from '@mui/material'
import { ChevronDown, MapPin, Pencil } from 'lucide-react'
import { useDB, type Band } from './data'
import { api, categories, refresh } from './Workspace'
import { FilterList } from './SenderRule'
export { SenderRule } from './SenderRule'
import {
  useLetters,
  loadLetters,
  statusOf,
  type Thread,
} from './Correspondence'
import { Menu } from './shared'
import { useDestinations, folderLabel } from './Folders'
export function City({ band }: { band: Band }) {
  const [value, set] = useState<string | null>(null)
  const patch = useDB((s) => s.patch)
  function save() {
    if (value !== null && value.trim() !== band.city)
      patch(
        band.id,
        { city: value.trim(), cityEdited: true },
        'Herkunftsort bearbeitet',
      )
    set(null)
  }
  return (
    <div className="cityEdit flex">
      <MapPin />
      {value === null ? (
        <button
          type="button"
          className="flex"
          title="Ort bearbeiten"
          onClick={() => set(band.city)}
        >
          {band.city || 'Ort ergänzen'}
          <Pencil />
        </button>
      ) : (
        <input
          autoFocus
          aria-label="Herkunftsort"
          maxLength={100}
          value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => set(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter') {
              e.preventDefault()
              e.stopPropagation()
              if (e.key === 'Escape') set(null)
              else e.currentTarget.blur()
            }
          }}
        />
      )}
    </div>
  )
}

export function tagName(t?: Thread, fallback?: string) {
  if (t?.manual && t.tag) return categories[t.tag]
  return statusOf(t) || categories[t?.tag || fallback || ''] || 'Sonstiges'
}
export async function organize(
  t: Thread,
  data: { folder?: number; tag?: string | null },
  notify: (s: string) => void,
) {
  try {
    await api('letters/organize', { id: t.id, owner: t.owner, ...data })
    await loadLetters()
    await refresh()
    const updated = useLetters.getState().threads.find((x) => x.id === t.id)
    if (updated?.folder !== undefined && updated.folder !== t.folder)
      notify('Verschoben in „' + folderLabel(updated.folder) + '“')
  } catch {
    notify('Änderung fehlgeschlagen. Bitte den Verlauf erneut öffnen.')
  }
}
export function MailTag({
  thread: t,
  notify,
  fallback,
}: {
  thread?: Thread
  notify: (s: string) => void
  fallback?: string
}) {
  const targets = useDestinations()
  if (!t?.owner)
    return (
      <span className="kindBadge" data-kind={fallback}>
        {tagName(t, fallback)}
      </span>
    )
  return (
    <div className="mailTag">
      <Menu
        title={
          <span className="kindBadge" data-kind={t.tag}>
            {tagName(t, fallback)}
            <ChevronDown />
          </span>
        }
        label={'Mail-Tag ändern · ' + tagName(t, fallback)}
        items={[
          ...Object.entries(categories).map(
            ([k, label]): [string, () => void, boolean] => [
              label,
              () => void organize(t, { tag: k }, notify),
              t.tag === k,
            ],
          ),
          [
            'Automatisch einordnen',
            () => void organize(t, { tag: null }, notify),
            !t.manual,
          ],
          ...targets
            .filter((f) => f.id !== t.folder)
            .map(({ id: n, path }): [string, () => void, boolean] => [
              'Verschieben · ' + path,
              () => void organize(t, { folder: n }, notify),
              false,
            ]),
        ]}
      />
    </div>
  )
}
export function MailRules({ close }: { close: () => void }) {
  const targets = useDestinations()
  const [rules, set] = useState({ ...useLetters.getState().rules })
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  return (
    <Dialog
      className="dialog"
      open
      fullWidth
      maxWidth="xs"
      onClose={close}
      aria-label="Mailregeln"
    >
      <div className="form mailRules">
        <h2>Mailregeln</h2>
        <FilterList />
        <h3>Ordner nach Tag</h3>
        <p>
          Wohin gehört ein Gespräch mit diesem Tag? Die Regeln gelten für
          bestehende und neue Verläufe in Bucko. Manuell verschobene Gespräche
          behalten ihren Ordner bis du den Tag änderst oder eine neue Antwort
          eintrifft.
        </p>
        {Object.entries(categories).map(([key, title]) => (
          <label key={key} className="flex">
            <span className="kindBadge" data-kind={key}>
              {title}
            </span>
            <select
              value={rules[key] ?? 0}
              onChange={(e) => set({ ...rules, [key]: +e.target.value })}
            >
              {targets.map(({ id: i, path }) => (
                <option key={i} value={i}>
                  {path}
                </option>
              ))}
            </select>
          </label>
        ))}
        <p>
          Bei einer neuen eingehenden Mail wird der Verlauf neu eingeordnet.
          Dein IMAP-Postfach bleibt unverändert.
        </p>
        {error && <p role="alert">Speichern fehlgeschlagen.</p>}
        <div className="flex bottom">
          <button className="btn" onClick={close}>
            Abbrechen
          </button>
          <span className="grow" />
          <button
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              wait(true)
              try {
                await api('letters/rules', { rules })
                await loadLetters()
                await refresh()
                close()
              } catch {
                wait(false)
                fail(true)
              }
            }}
          >
            Regeln speichern
          </button>
        </div>
      </div>
    </Dialog>
  )
}

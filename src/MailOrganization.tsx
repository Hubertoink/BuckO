import { useState } from 'react'
import { Dialog } from '@mui/material'
import { ChevronDown, MapPin, Pencil } from 'lucide-react'
import { useDB, type Band } from './data'
import { api, categories, refresh, useServer } from './Workspace'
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
export function SenderRule({
  email,
  once,
  thread,
  close,
}: {
  email: string
  once?: boolean
  thread?: number
  close: () => void
}) {
  const config = useServer((s) => s.config)
  const active = config?.senderRules?.[email]
  const [messages] = useState(() =>
    (useLetters.getState().bySender.get(email) || [])
      .filter((x) => thread === undefined || x.thread.id === thread)
      .map((x) => x.message)
      .filter((m) => m.inbound)
      .sort((a, b) => b.stamp.localeCompare(a.stamp)),
  )
  const [existing, include] = useState(!!messages.length && !!once)
  const [future, enable] = useState(!once && active === undefined)
  const [imap, mirror] = useState(active ?? false)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [status, finish] = useState('')
  async function save() {
    wait(true)
    fail('')
    try {
      const { moved, pending } = await api('sender-rule', {
        email,
        imap,
        action: future ? 'always' : 'once',
        ids: existing ? messages.map((m) => m.id) : [],
      })
      finish(
        [
          future && 'Absenderregel aktiviert.',
          moved > 0 &&
            moved +
              (moved === 1 ? ' Mail' : ' Mails') +
              ' im Bucko-Papierkorb.',
          pending > 0 &&
            'Beim nächsten IMAP-Abruf werden die Originale verschoben.',
        ]
          .filter(Boolean)
          .join(' '),
      )
      void Promise.all([loadLetters(), refresh()]).catch(() =>
        fail('Bitte die Ansicht neu laden.'),
      )
    } catch {
      fail(
        'Änderung fehlgeschlagen. Bitte die Auswahl erneut öffnen und prüfen.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      className="dialog"
      open
      fullWidth
      maxWidth="xs"
      onClose={busy ? undefined : close}
      aria-label="Absenderregel"
    >
      <div className="form senderRule">
        <h2>In den Papierkorb</h2>
        <strong>{email}</strong>
        {status ? (
          <p role="status">{status}</p>
        ) : (
          <>
            <p>
              Nur Eingänge von genau dieser Adresse. Andere Absender und eigene
              Antworten bleiben erhalten.
            </p>
            {active !== undefined ? (
              <p>
                Regel für neue Mails aktiv ·{' '}
                {active ? 'Bucko und IMAP' : 'nur Bucko'}
              </p>
            ) : (
              <label>
                <input
                  type="checkbox"
                  checked={future}
                  onChange={(e) => enable(e.target.checked)}
                />
                Neue Mails immer verschieben
              </label>
            )}
            <label>
              <input
                type="checkbox"
                disabled={!messages.length}
                checked={existing}
                onChange={(e) => include(e.target.checked)}
              />
              {messages.length} vorhandene{' '}
              {messages.length === 1 ? 'Mail' : 'Mails'}{' '}
              {thread === undefined
                ? 'aus allen Bucko-Ordnern'
                : 'aus diesem Verlauf'}{' '}
              verschieben
            </label>
            {!!messages.length && (
              <details>
                <summary>Betreffzeilen prüfen</summary>
                <div>
                  {messages.map((m) => (
                    <p key={m.id}>
                      {new Date(m.stamp).toLocaleDateString('de-DE')} ·{' '}
                      {m.subject}
                    </p>
                  ))}
                </div>
              </details>
            )}
            {config?.mail && (
              <label>
                <input
                  type="checkbox"
                  checked={imap}
                  onChange={(e) => mirror(e.target.checked)}
                />
                Auch Originale im IMAP-Postfach verschieben
              </label>
            )}
            <p>
              {imap
                ? 'Bucko verschiebt Originale aus dem IMAP-Eingang in den Papierkorb des Anbieters. Dort können sie automatisch gelöscht werden. Wiederherstellen in Bucko gilt nur lokal.'
                : 'Das Original bleibt im Postfach. Du kannst die Mail im Bucko-Papierkorb wiederherstellen.'}
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex bottom">
          <button className="btn" disabled={busy} onClick={close}>
            {status ? 'Schließen' : 'Abbrechen'}
          </button>
          <span className="grow" />
          {!status && (
            <button
              className="btn primary"
              disabled={busy || (!future && !existing)}
              onClick={save}
            >
              {future
                ? existing
                  ? 'Aktivieren und verschieben'
                  : 'Regel aktivieren'
                : 'Jetzt verschieben'}
            </button>
          )}
        </div>
      </div>
    </Dialog>
  )
}

export function MailRules({ close }: { close: () => void }) {
  const senders = useServer((s) => s.config?.senderRules)
  const pending = useServer((s) => s.config?.pendingTrash)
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
        <h3>Absender → Papierkorb</h3>
        <p>
          Rechtsklick auf eine Mail → Absenderregel erstellen. Entfernen stoppt
          die Regel für neue Mails.
        </p>
        {Object.entries(senders || {}).map(([email, imap]) => (
          <div className="flex between senderRow" key={email}>
            <span>
              {email}
              <small>{imap ? 'Bucko und IMAP' : 'Nur Bucko'}</small>
            </span>
            <button
              type="button"
              className="btn"
              disabled={busy}
              aria-label={'Regel entfernen für ' + email}
              onClick={async () => {
                wait(true)
                try {
                  await api('sender-rule', {
                    action: 'remove',
                    email,
                    ids: [],
                    imap: false,
                  })
                  await refresh()
                } catch {
                  fail(true)
                } finally {
                  wait(false)
                }
              }}
            >
              Entfernen
            </button>
          </div>
        ))}
        {!!pending && (
          <p role="status">
            {pending} ausstehende IMAP-Verschiebungen · siehe Einstellungen →
            E-Mail
          </p>
        )}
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

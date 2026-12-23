import { Dialog } from '@mui/material'
import { useState } from 'react'
import { Trash2, Send } from 'lucide-react'
import { WindowClose } from './shared'
import { useDB, type Draft } from './data'
import { api, flushWorkspace, refresh, useServer } from './Workspace'
import { live } from './mode'

export function DiscardDraft({
  draft,
  cancel,
  done,
}: {
  draft: Draft
  cancel: () => void
  done: () => void
}) {
  const save = useDB((s) => s.saveDraft)
  return (
    <Dialog
      open
      className="dialog mailDecision"
      aria-label="Entwurf verwerfen"
      onClose={cancel}
      maxWidth="xs"
      fullWidth
    >
      <WindowClose run={cancel} label="Zurück" />
      <div className="form">
        <h2>Entwurf verwerfen?</h2>
        <strong>{draft.subject || 'Ohne Betreff'}</strong>
        <p>
          Der Entwurf wird gelöscht. Der bisherige Mailverlauf bleibt erhalten.
        </p>
        <div className="bottom flex">
          <button className="btn" type="button" autoFocus onClick={cancel}>
            Abbrechen
          </button>
          <span className="grow" />
          <button
            type="button"
            className="btn discardNow"
            onClick={() => {
              save(draft, true)
              done()
            }}
          >
            <Trash2 />
            Verwerfen
          </button>
        </div>
      </div>
    </Dialog>
  )
}

export function SendMail({
  draft,
  cancel,
  done,
}: {
  draft: Draft
  cancel: () => void
  done: (msg: string) => void
}) {
  const config = useServer((s) => s.config)
  const save = useDB((s) => s.saveDraft)
  const [busy, setBusy] = useState(false)
  const [problem, fail] = useState('')
  const [warning, warn] = useState('')
  async function send() {
    if (busy || problem) return
    if (!live) {
      save({ ...draft, sent: true })
      done('Im lokalen Ordner „Gesendet“ gespeichert')
      return
    }
    setBusy(true)
    try {
      try {
        await flushWorkspace()
      } catch {
        return fail(
          'Der Entwurf ist noch nicht synchronisiert. Bitte prüfe die Verbindung.',
        )
      }
      const result = await api('outgoing', {
        action: 'send',
        confirmed: true,
        from: config?.user,
        draft,
      })
      if (!['sent', 'partial', 'already'].includes(result.status)) {
        const errors: Record<string, string> = {
          invalid:
            'Bitte prüfe die Adressen, den Betreff und die Nachricht (max. 24.000 Zeichen).',
          auth: 'Anmeldung bei STRATO fehlgeschlagen. Prüfe den Versandzugang im Workspace.',
          stale:
            'Der Entwurf wurde zwischenzeitlich geändert. Bitte öffne ihn erneut.',
          failed:
            'Der Mailserver hat die Nachricht nicht angenommen. Der Entwurf bleibt erhalten.',
        }
        return fail(
          errors[result.status] ||
            'Versandstatus unklar. Prüfe „Gesendet“, bevor du eine neue Mail erstellst. Bucko versendet diesen Entwurf nicht erneut.',
        )
      }
      save(draft, true)
      const notices: string[] = []
      if (result.status === 'partial')
        notices.push(
          'Nicht angenommen für ' +
            result.rejected.join(', ') +
            '. Die übrigen Empfänger wurden akzeptiert.',
        )
      if (result.status !== 'already' && !result.copied)
        notices.push(
          'Die Kopie im „Gesendet“-Ordner deines Mailservers konnte nicht gespeichert werden.',
        )
      if (result.status !== 'already' && !result.saved)
        notices.push('Die Kopie in Bucko fehlt noch.')
      try {
        await flushWorkspace()
        await refresh()
      } catch {
        notices.push(
          'Bitte lade Bucko neu, um den Entwurfsordner zu aktualisieren.',
        )
      }
      if (notices.length) warn(notices.join(' '))
      else
        done(
          result.status === 'already' ? 'Bereits versendet' : 'E-Mail gesendet',
        )
    } catch {
      fail(
        'Keine sichere Versandbestätigung. Prüfe zuerst „Gesendet“. Dein Entwurf bleibt erhalten.',
      )
    } finally {
      setBusy(false)
    }
  }
  const exit = () => {
    if (!busy) {
      if (warning) done('Versand abgeschlossen')
      else cancel()
    }
  }
  return (
    <Dialog
      open
      className="dialog mailDecision"
      aria-label="Versand prüfen"
      onClose={exit}
      maxWidth="sm"
      fullWidth
    >
      {!busy && <WindowClose run={exit} label="Zurück" />}
      <div className="form">
        <h2>
          {warning
            ? 'Versand abgeschlossen'
            : live
              ? 'E-Mail senden?'
              : 'Versand simulieren?'}
        </h2>
        {!live && <p>Es wird keine echte E-Mail verschickt.</p>}
        <dl>
          {[
            ['Von', config?.user],
            ['An', draft.to],
            ['Cc', draft.cc],
            ['Bcc', draft.bcc],
            ['Betreff', draft.subject],
          ].map(([k, v]) =>
            v ? (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ) : null,
          )}
        </dl>
        <div className="sendPreview">{draft.body}</div>
        {(warning || problem) && <p role="alert">{warning || problem}</p>}
        <div className="bottom flex">
          <button
            type="button"
            className="btn"
            disabled={busy}
            autoFocus
            onClick={exit}
          >
            {warning
              ? 'Schließen'
              : problem
                ? 'Zurück zum Entwurf'
                : 'Abbrechen'}
          </button>
          <span className="grow" />
          {!warning && !problem && (
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={send}
            >
              <Send />
              {busy ? 'Wird gesendet …' : live ? 'Jetzt senden' : 'Simulieren'}
            </button>
          )}
        </div>
      </div>
    </Dialog>
  )
}

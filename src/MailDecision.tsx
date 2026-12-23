import { Dialog } from '@mui/material'
import { Trash2 } from 'lucide-react'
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

export async function sendDraft(draft: Draft) {
  const config = useServer.getState().config
  const save = useDB.getState().saveDraft
  const fail = (error: string) => ({ error })
  if (!live) {
    save({ ...draft, sent: true })
    return { success: 'Im lokalen Ordner „Gesendet“ gespeichert' }
  }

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
    return {
      success:
        result.status === 'already' ? 'Bereits versendet' : 'E-Mail gesendet',
      warning: notices.join(' '),
    }
  } catch {
    return fail(
      'Keine sichere Versandbestätigung. Prüfe zuerst „Gesendet“. Dein Entwurf bleibt erhalten.',
    )
  }
}

export function DeliveryNotice({
  message,
  accepted,
  close,
}: {
  message: string
  accepted: boolean
  close: () => void
}) {
  return (
    <Dialog
      open
      className="dialog mailDecision"
      onClose={close}
      maxWidth="xs"
      fullWidth
      aria-label="Versandstatus"
    >
      <WindowClose run={close} label="Schließen" />
      <div className="form">
        <h2>{accepted ? 'Versand abgeschlossen' : 'Versand prüfen'}</h2>
        <p role="alert">{message}</p>
        <div className="bottom flex">
          <span className="grow" />
          <button type="button" className="btn" autoFocus onClick={close}>
            {accepted ? 'Schließen' : 'Zurück zum Entwurf'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

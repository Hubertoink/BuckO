import { useState } from 'react'
import { Dialog } from '@mui/material'
import { Trash2, Undo2, X } from 'lucide-react'
import { useDB, type Band } from './data'
import { Icon } from './shared'

export function RestoreBand({ band }: { band: Band }) {
  const { artists, patch } = useDB()
  const duplicate = artists.some(
    (x) =>
      !x.deleted &&
      x.name.trim().toLowerCase() === band.name.trim().toLowerCase() &&
      x.email.toLowerCase() === band.email.toLowerCase(),
  )
  return duplicate ? (
    <small>Profil bereits vorhanden</small>
  ) : (
    <button
      type="button"
      className="btn"
      onClick={() =>
        patch(band.group, { deleted: false }, 'Band wiederhergestellt')
      }
    >
      <Undo2 />
      Wiederherstellen
    </button>
  )
}
export function BandBin() {
  const [open, show] = useState(false)
  const bands = useDB((s) => s.artists).filter(
    (b) => b.deleted && b.id === b.group,
  )
  if (!bands.length) return null
  return (
    <>
      <Icon label="Gelöschte Bands" run={() => show(true)}>
        <Trash2 />
      </Icon>
      <Dialog
        className="dialog"
        open={open}
        onClose={() => show(false)}
        fullWidth
        maxWidth="sm"
        aria-label="Gelöschte Bands"
      >
        <div className="form">
          <div className="flex between">
            <h2>Gelöschte Bands</h2>
            <Icon label="Schließen" run={() => show(false)}>
              <X />
            </Icon>
          </div>
          {bands.map((b) => (
            <div key={b.id} className="trashChoice flex bandRestore">
              <span className="grow">
                <strong>{b.name}</strong>
                <small>{b.city}</small>
              </span>
              <RestoreBand band={b} />
            </div>
          ))}
        </div>
      </Dialog>
    </>
  )
}
export function RemoveBand({
  band,
  dismiss,
}: {
  band: Band
  dismiss?: () => void
}) {
  const [open, show] = useState(false)
  const { artists, events, patch } = useDB()
  const dates = events.filter(
    (e) => artists[e.band]?.group === band.group,
  ).length
  return (
    <>
      <button
        className="removeBand flex"
        type="button"
        onClick={() => show(true)}
      >
        <Trash2 />
        Band löschen
      </button>
      <Dialog
        className="dialog slotDecision"
        fullWidth
        maxWidth="xs"
        open={open}
        aria-labelledby="remove-band-title"
        onClose={() => show(false)}
      >
        <div className="form">
          <div className="flex between">
            <h2 id="remove-band-title">Band löschen?</h2>
            <Icon label="Zurück zum Bandprofil" run={() => show(false)}>
              <X />
            </Icon>
          </div>
          <strong className="removalName">{band.name}</strong>
          <p>
            Das Profil verschwindet aus Artists, Bookings und der Bandauswahl.
            Deine E-Mails und{' '}
            {dates === 1
              ? 'der verknüpfte Termin'
              : dates
                ? 'alle ' + dates + ' verknüpften Termine'
                : 'Kalendereinträge'}{' '}
            bleiben erhalten.
          </p>
          <p>
            Unter „Artists“ kannst du die Band über das Papierkorb-Symbol
            wiederherstellen.
          </p>
          <div className="bottom flex">
            <button
              className="btn"
              type="button"
              autoFocus
              onClick={() => show(false)}
            >
              Abbrechen
            </button>
            <button
              className="btn removeSlot"
              type="button"
              onClick={() => {
                patch(band.group, { deleted: true }, 'Band gelöscht')
                show(false)
                dismiss?.()
              }}
            >
              <Trash2 />
              Band löschen
            </button>
          </div>
        </div>
      </Dialog>
    </>
  )
}

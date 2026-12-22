import { useState } from 'react'
import { Pencil, Check, X } from 'lucide-react'
import { useDB, type Band } from './data'
export function BandContact({ band: b }: { band: Band }) {
  const { artists, patch } = useDB()
  const [editing, edit] = useState(false)
  const [name, set] = useState('')
  const [email, address] = useState('')
  const contact = b.contactName ?? (b.sender === b.name ? '' : b.sender)
  const duplicate = artists.some(
    (x) =>
      x.group !== b.group &&
      !x.deleted &&
      x.name.toLowerCase() === b.name.toLowerCase() &&
      x.email.toLowerCase() === email.trim().toLowerCase(),
  )
  if (!editing)
    return (
      <button
        type="button"
        className="bandContact"
        aria-label="Kontakt bearbeiten"
        title="Kontakt bearbeiten"
        onClick={() => {
          set(contact)
          address(b.email)
          edit(true)
        }}
      >
        <span className="flex between">
          Kontakt
          <Pencil />
        </span>
        <span>
          {b.name}
          {b.city ? ' aus ' + b.city : ''}
        </span>
        <span>
          {[contact, b.email].filter(Boolean).join(' · ') || 'Kontakt ergänzen'}
        </span>
      </button>
    )
  return (
    <form
      className="contactEdit"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          edit(false)
        }
      }}
      onSubmit={(e) => {
        e.preventDefault()
        if (duplicate) return
        patch(
          b.id,
          { email: email.trim().toLowerCase(), contactName: name.trim() },
          'Kontakt bearbeitet',
        )
        edit(false)
      }}
    >
      <div className="flex between">
        <h3>Kontakt</h3>
        <div className="flex">
          <button
            className="icon"
            aria-label="Kontaktbearbeitung abbrechen"
            title="Abbrechen"
            type="button"
            onClick={() => edit(false)}
          >
            <X />
          </button>
          <button
            className="icon"
            disabled={duplicate}
            aria-label="Kontakt speichern"
            title="Kontakt speichern"
          >
            <Check />
          </button>
        </div>
      </div>
      <label>
        Ansprechperson
        <input
          autoFocus
          autoComplete="off"
          maxLength={120}
          value={name}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <label>
        E-Mail
        <input
          type="email"
          autoComplete="off"
          maxLength={254}
          value={email}
          onChange={(e) => address(e.target.value)}
        />
      </label>
      {duplicate && (
        <small role="alert">
          Diese Band mit dieser Adresse ist bereits vorhanden.
        </small>
      )}
    </form>
  )
}

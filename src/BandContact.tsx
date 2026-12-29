import { BandContactFields } from './BandContactFields'
import { useRef, useState } from 'react'
import { Pencil, Check, X, Mail, Copy } from 'lucide-react'
import { useDB, type Band } from './data'
export function BandName({ band: b }: { band: Band }) {
  const { artists, patch } = useDB()
  const [value, set] = useState<string | null>(null)
  const name = value?.trim() || ''
  const duplicate = artists.some(
    (x) =>
      !x.deleted &&
      x.group !== b.group &&
      x.name.toLowerCase() === name.toLowerCase() &&
      x.email.toLowerCase() === b.email.toLowerCase(),
  )
  function save() {
    if (duplicate) return
    if (name && name !== b.name) {
      patch(
        b.id,
        {
          name,
          automatic: false,
          ...(b.manual && b.sender === b.name ? { sender: name } : {}),
        },
        'Bandname bearbeitet',
      )
    }
    set(null)
  }
  return (
    <div className="caption bandNameEdit">
      {value === null ? (
        <button
          type="button"
          title="Bandname bearbeiten"
          onClick={() => set(b.name)}
        >
          <strong>{b.name}</strong>
        </button>
      ) : (
        <>
          <input
            autoFocus
            aria-label="Bandname"
            maxLength={100}
            value={value}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape' || e.key === 'Enter') {
                e.preventDefault()
                e.stopPropagation()
                if (e.key === 'Escape') set(null)
                else if (!duplicate) e.currentTarget.blur()
              }
            }}
          />
          {duplicate && (
            <small role="alert">
              Diese Band mit dieser Adresse gibt es schon.
            </small>
          )}
        </>
      )}
    </div>
  )
}
export function BandContact({
  band: b,
  compose,
  toast,
}: {
  band: Band
  compose: () => void
  toast: (message: string) => void
}) {
  const { artists, patch } = useDB()
  const [editing, edit] = useState(false)
  const emailLink = useRef<HTMLAnchorElement>(null)
  const [name, set] = useState('')
  const [email, address] = useState('')
  const raw = (b.contactName ?? b.sender).trim()
  const contact = [b.email, b.name].some(
    (v) => v.trim().toLowerCase() === raw.toLowerCase(),
  )
    ? ''
    : raw
  const duplicate = artists.some(
    (x) =>
      x.group !== b.group &&
      !x.deleted &&
      x.name.toLowerCase() === b.name.toLowerCase() &&
      x.email.toLowerCase() === email.trim().toLowerCase(),
  )
  if (!editing) {
    async function copy() {
      const link = emailLink.current
      if (!link) return
      try {
        await navigator.clipboard.writeText(b.email)
        toast('Adresse kopiert')
      } catch {
        const range = document.createRange()
        range.selectNodeContents(link)
        window.getSelection()?.removeAllRanges()
        window.getSelection()?.addRange(range)
        toast('Adresse markiert · Mit Strg+C kopieren')
      }
    }
    function begin() {
      set(contact)
      address(b.email)
      edit(true)
    }
    return (
      <div className="bandContact">
        <button
          type="button"
          aria-label="Kontakt bearbeiten"
          title="Kontakt bearbeiten"
          onClick={begin}
        >
          <Pencil />
        </button>
        <Mail />
        <div>
          {contact && (
            <>
              <button
                type="button"
                title="Ansprechperson bearbeiten"
                onClick={begin}
              >
                {contact}
              </button>{' '}
              ·{' '}
            </>
          )}
          {b.email ? (
            <a
              ref={emailLink}
              href={'mailto:' + b.email}
              title="Nachricht schreiben · Rechtsklick zum Kopieren"
              onClick={(e) => {
                e.preventDefault()
                compose()
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                void copy()
              }}
            >
              {b.email}
            </a>
          ) : (
            <button type="button" onClick={begin}>
              E-Mail ergänzen
            </button>
          )}
          {b.email && (
            <button
              className="copyContact"
              aria-label="Adresse kopieren"
              title="Adresse kopieren"
              onClick={copy}
            >
              <Copy />
            </button>
          )}
        </div>
      </div>
    )
  }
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
      <BandContactFields
        band={b}
        name={name}
        email={email}
        set={set}
        address={address}
      />
      {duplicate && (
        <small role="alert">
          Diese Band mit dieser Adresse ist bereits vorhanden.
        </small>
      )}
    </form>
  )
}

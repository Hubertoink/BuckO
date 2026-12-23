import { useEffect, useState } from 'react'
import { Dialog } from '@mui/material'
import { BookUser, Mail, Pencil, Trash2, X } from 'lucide-react'
import { live } from './mode'
import { api, useServer } from './Workspace'
import { useDB } from './data'
type Contact = { address: string; label: string; manual: boolean }
export function useContacts() {
  const { artists, drafts } = useDB()
  const [saved, set] = useState<Contact[]>([])
  const [error, fail] = useState(false)
  const version = useServer((s) => s.config?.version)
  const [refresh, update] = useState(0)
  useEffect(() => {
    if (!live) return
    let current = true
    api('contacts')
      .then((data) => {
        if (current) {
          set(data)
          fail(false)
        }
      })
      .catch(() => {
        if (current) fail(true)
      })
    return () => {
      current = false
    }
  }, [version, refresh])
  const map = new Map<
    string,
    { name: string; sender: string; email: string; saved: boolean }
  >()
  const labels = new Map<string, Set<string>>()
  function add(
    email: string,
    sender: string,
    name: string,
    saved = false,
    artist = false,
  ) {
    email = email.trim().toLowerCase()
    if (!email) return
    const contact = map.get(email)
    if (!contact) map.set(email, { name, sender, email, saved })
    if (artist) {
      const names = labels.get(email) ?? new Set<string>()
      if (name) names.add(name)
      labels.set(email, names)
      if (
        contact &&
        (!contact.sender || contact.sender.toLowerCase() === email)
      )
        contact.sender = sender || email
    }
  }
  for (const x of saved)
    add(
      x.address,
      x.label || x.address,
      x.manual ? 'Kontakt' : 'Gesendet',
      true,
    )
  for (const x of artists)
    if (!x.deleted) add(x.email, x.contactName || x.sender, x.name, false, true)
  for (const d of drafts.filter((d) => d.sent))
    for (const email of [d.to, d.cc, d.bcc].join(',').split(','))
      add(email, email, 'Gesendet')
  return {
    contacts: [...map.values()].map((x) => ({
      ...x,
      name: [...(labels.get(x.email) ?? [])].join(' · ') || x.name,
    })),
    error,
    refresh: () => update((i) => i + 1),
  }
}
export function ContactBook({ write }: { write: (email: string) => void }) {
  const [open, show] = useState(false)
  return (
    <>
      <button
        className="icon"
        title="Kontaktbuch"
        aria-label="Kontaktbuch"
        onClick={() => show(true)}
      >
        <BookUser />
      </button>
      <Dialog
        open={open}
        className="dialog"
        maxWidth="xs"
        fullWidth
        onClose={() => show(false)}
        aria-label="Kontaktbuch"
      >
        {open && <Book close={() => show(false)} write={write} />}
      </Dialog>
    </>
  )
}
function Book({
  close,
  write,
}: {
  close: () => void
  write: (email: string) => void
}) {
  const { contacts, error, refresh } = useContacts()
  const [q, query] = useState(''),
    [name, label] = useState(''),
    [email, address] = useState(''),
    [msg, note] = useState('')
  const [remove, ask] = useState('')
  async function change(deleting = false) {
    try {
      await api('contacts', {
        label: name,
        address: deleting ? remove : email,
        remove: deleting,
      })
      ask('')
      address('')
      label('')
      query('')
      refresh()
      note(deleting ? 'Kontakt entfernt.' : 'Kontakt gespeichert.')
    } catch {
      note('Kontakt konnte nicht gespeichert werden. Prüfe die Adresse.')
    }
  }
  return (
    <div className="form book">
      <div className="close">
        <button aria-label="Schließen" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      <h2>Kontaktbuch</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void change()
        }}
      >
        <input
          placeholder="Name"
          aria-label="Name"
          required
          value={name}
          onChange={(e) => label(e.target.value)}
        />
        <input
          type="email"
          placeholder="E-Mail"
          aria-label="E-Mail"
          required
          value={email}
          onChange={(e) => address(e.target.value)}
        />
        <button className="btn primary full">Kontakt speichern</button>
      </form>
      {(msg || error) && (
        <p role="status">{error ? 'Kontaktbuch nicht erreichbar.' : msg}</p>
      )}
      <input
        type="search"
        placeholder="Kontakte durchsuchen"
        value={q}
        onChange={(e) => query(e.target.value)}
      />
      {contacts
        .filter((x) =>
          (x.name + ' ' + x.sender + ' ' + x.email)
            .toLowerCase()
            .includes(q.toLowerCase()),
        )
        .map((x) => (
          <div key={x.email} className="bookRow flex">
            <button
              onClick={() => {
                close()
                write(x.email)
              }}
              title="Nachricht schreiben"
            >
              <b>{x.sender}</b>
              <br />
              {x.email} · {x.name}
            </button>
            {remove === x.email ? (
              <>
                <button onClick={() => change(true)}>Entfernen</button>
                <button onClick={() => ask('')}>Abbrechen</button>
              </>
            ) : (
              <>
                <button
                  className="icon"
                  aria-label="Nachricht schreiben"
                  onClick={() => {
                    close()
                    write(x.email)
                  }}
                >
                  <Mail />
                </button>
                <button
                  className="icon"
                  aria-label="Bearbeiten"
                  onClick={() => {
                    label(x.sender)
                    address(x.email)
                  }}
                >
                  <Pencil />
                </button>
                {x.saved && (
                  <button
                    className="icon"
                    aria-label="Entfernen"
                    onClick={() => ask(x.email)}
                  >
                    <Trash2 />
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      {!contacts.length && <p>Noch keine Kontakte.</p>}
    </div>
  )
}

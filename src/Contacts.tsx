import { SearchBox, WindowClose } from './shared'
import { useEffect, useState } from 'react'
import { Dialog, Popover } from '@mui/material'
import { BookUser, Mail, Pencil, Plus, Trash2 } from 'lucide-react'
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
        className="dialog bookDialog"
        maxWidth="xs"
        fullWidth
        onClose={() => show(false)}
        aria-label="Kontaktbuch"
      >
        <WindowClose run={() => show(false)} />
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
  const [q, query] = useState('')
  const [msg, note] = useState('')
  const [remove, ask] = useState('')
  const [editor, setEditor] = useState<{
    anchor: HTMLButtonElement
    contact?: BookContact
  } | null>(null)
  function edit(anchor: HTMLButtonElement, contact?: BookContact) {
    ask('')
    note('')
    setEditor({ anchor, contact })
  }
  async function removeContact() {
    try {
      await api('contacts', { address: remove, remove: true })
      ask('')
      refresh()
      note('Kontakt entfernt.')
    } catch {
      note('Entfernen fehlgeschlagen.')
    }
  }
  const visible = contacts.filter((x) =>
    (x.name + ' ' + x.sender + ' ' + x.email)
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  )
  return (
    <div className="form book">
      <div className="bookHeading flex">
        <h2>Kontaktbuch</h2>
        <button
          className="icon bookAdd"
          aria-label="Kontakt hinzufügen"
          title="Kontakt hinzufügen"
          aria-haspopup="dialog"
          aria-expanded={!!editor && !editor.contact}
          onClick={(e) => edit(e.currentTarget)}
        >
          <Plus />
        </button>
        <span role="status">{msg}</span>
      </div>
      {error && <p role="alert">Kontaktbuch nicht erreichbar.</p>}
      <SearchBox
        type="search"
        placeholder="Kontakte durchsuchen"
        value={q}
        change={(text) => {
          query(text)
          note('')
          ask('')
        }}
      />
      <div className="bookList">
        {visible.map((x) => (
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
                <button onClick={removeContact}>Entfernen</button>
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
                  title="Bearbeiten"
                  aria-haspopup="dialog"
                  aria-expanded={editor?.contact?.email === x.email}
                  onClick={(e) => edit(e.currentTarget, x)}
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
        {!visible.length && (
          <p>{q ? 'Keine passenden Kontakte.' : 'Noch keine Kontakte.'}</p>
        )}
      </div>
      {editor && (
        <ContactEditor
          anchor={editor.anchor}
          contact={editor.contact}
          close={() => setEditor(null)}
          saved={() => {
            if (!editor.contact) query('')
            setEditor(null)
            refresh()
            note('Kontakt gespeichert.')
          }}
        />
      )}
    </div>
  )
}

type BookContact = ReturnType<typeof useContacts>['contacts'][number]
function ContactEditor({
  anchor,
  contact,
  close,
  saved,
}: {
  anchor: HTMLButtonElement
  contact?: BookContact
  close: () => void
  saved: () => void
}) {
  const [name, setName] = useState(contact?.sender ?? '')
  const [email, setEmail] = useState(contact?.email ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const title = contact ? 'Kontakt bearbeiten' : 'Neuer Kontakt'
  const rect = anchor.getBoundingClientRect()
  const above =
    window.innerHeight - rect.bottom < 300 &&
    rect.top > window.innerHeight - rect.bottom
  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api('contacts', {
        label: name.trim(),
        address: email.trim(),
        previous: contact?.saved ? contact.email : undefined,
      })
      saved()
    } catch (e) {
      setError(
        String(e).includes('409')
          ? 'Diese Adresse ist bereits vergeben oder der Kontakt wurde geändert.'
          : 'Kontakt konnte nicht gespeichert werden. Prüfe die Adresse.',
      )
      setBusy(false)
    }
  }
  return (
    <Popover
      open
      anchorEl={contact ? anchor : anchor.parentElement}
      onClose={() => {
        if (!busy) close()
      }}
      anchorOrigin={{
        horizontal: contact ? 'right' : 'left',
        vertical: above ? 'top' : 'bottom',
      }}
      transformOrigin={{
        horizontal: contact ? 'right' : 'left',
        vertical: above ? 'bottom' : 'top',
      }}
      slotProps={{
        paper: {
          className: 'contactEditor',
          style: { marginTop: above ? -5 : 5 },
          role: 'dialog',
          'aria-label': title,
        },
      }}
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <h3>{title}</h3>
        <label>
          Name
          <input
            autoFocus
            autoComplete="off"
            maxLength={120}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          E-Mail
          <input
            type="email"
            autoComplete="off"
            maxLength={254}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="flex">
          <button type="button" className="btn" disabled={busy} onClick={close}>
            Abbrechen
          </button>
          <button
            className="btn primary"
            disabled={busy || !name.trim() || !email.trim()}
          >
            {busy ? 'Speichern …' : 'Kontakt speichern'}
          </button>
        </div>
      </form>
    </Popover>
  )
}

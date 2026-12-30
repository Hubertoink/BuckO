import { useState, type DragEvent } from 'react'
import { Dialog, Menu as Popup, MenuItem, Divider } from '@mui/material'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderPlus,
  Check,
  Plus,
  Pencil,
  Trash2,
  FolderInput,
  ListFilter,
  Link2,
  Mail,
  MailOpen,
  Star,
  Archive,
  Undo2,
  ArrowRight,
} from 'lucide-react'
import { useLetters, loadLetters, type CustomFolder } from './Correspondence'
import { api, refresh } from './Workspace'
import { MailCounter, countDescription, type MailCount } from './shared'
import { folders } from './data'
import { live } from './mode'

export const mailFolders = live ? [...folders, 'Erledigt'] : folders
type Node = CustomFolder & { depth: number; path: string }
export function tree(custom: CustomFolder[]) {
  const items: Node[] = []
  const seen = new Set<number>()
  function visit(f: CustomFolder, depth: number, base: string) {
    if (seen.has(f.id)) return
    seen.add(f.id)
    const path = base ? base + ' / ' + f.name : f.name
    items.push({ ...f, depth, path })
    for (const child of custom)
      if (child.parent === f.id) visit(child, depth + 1, path)
  }
  mailFolders.forEach((name, id) => visit({ id, name, parent: -1 }, 0, ''))
  for (const child of custom) if (child.parent === -1) visit(child, 0, '')
  return items
}
export const canMoveTo = (id: number) => [0, 3, 5].includes(id) || id >= 6
export const folderLabel = (id: number) =>
  mailFolders[id] ||
  useLetters.getState().folders.find((f) => f.id === id)?.name ||
  'Ordner'
export function useDestinations() {
  return tree(useLetters((s) => s.folders)).filter((f) => canMoveTo(f.id))
}

export type FolderEdit = {
  forRule?: boolean
  item?: CustomFolder
  parent: number
  after?: (id: number) => void
}
export async function saveFolder(data: {
  id?: number
  name: string
  parent: number
  remove?: boolean
}) {
  const result = await api('letters/folders', data)
  await loadLetters()
  await refresh()
  return result.folder as CustomFolder | undefined
}
export function FolderEditor({
  edit,
  close,
}: {
  edit: FolderEdit
  close: () => void
}) {
  const { item, after } = edit
  const [name, set] = useState(item?.name || '')
  const [parent, move] = useState(edit.parent)
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const [remove, ask] = useState(false)
  const items = useDestinations()
  const excluded = new Set([item?.id])
  const choices = items.filter((f) => {
    if (excluded.has(f.parent)) excluded.add(f.id)
    return !excluded.has(f.id)
  })
  const title = remove
    ? 'Ordner löschen?'
    : item
      ? 'Ordner bearbeiten'
      : 'Ordner erstellen'
  return (
    <Dialog
      open
      onClose={close}
      className="dialog folderEditor"
      aria-label={title}
      fullWidth
      maxWidth="xs"
    >
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy || !name.trim()) return
          wait(true)
          try {
            const saved = await saveFolder({
              name,
              parent,
              id: item?.id,
              remove,
            })
            close()
            after?.(saved?.id ?? 0)
          } catch (e) {
            warn(
              String(e).includes('409')
                ? remove
                  ? 'Der Ordner enthält noch Mails oder Unterordner oder wird von einer Regel verwendet.'
                  : 'Dieser Ordnername ist hier schon vergeben.'
                : 'Speichern fehlgeschlagen. Prüfe den Namen und den übergeordneten Ordner.',
            )
            wait(false)
          }
        }}
      >
        <h2>{title}</h2>
        {remove ? (
          <p>
            „{item?.name}“ kann nur gelöscht werden, wenn der Ordner leer ist
            und keine Mailregel auf ihn verweist.
          </p>
        ) : (
          <>
            <label>
              Ordnername
              <input
                value={name}
                onChange={(e) => set(e.target.value)}
                required
                autoFocus
                maxLength={60}
              />
            </label>
            <label>
              Übergeordneter Ordner
              <select
                value={parent}
                onChange={(e) => move(Number(e.target.value))}
              >
                <option value={-1}>Hauptebene</option>
                {choices.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.path}
                  </option>
                ))}
              </select>
            </label>
            <p>
              Der Ordner wird in Bucko auf allen Geräten synchronisiert. Dein
              IMAP-Postfach bleibt unverändert.
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex bottom">
          {item && !remove && (
            <button
              type="button"
              className="icon"
              aria-label="Ordner löschen"
              title="Ordner löschen"
              onClick={() => {
                warn('')
                ask(true)
              }}
            >
              <Trash2 />
            </button>
          )}
          <span className="grow" />
          <button type="button" className="btn" onClick={close}>
            Abbrechen
          </button>
          <button className="btn primary" disabled={!name.trim() || busy}>
            {remove
              ? 'Ordner löschen'
              : item
                ? 'Speichern'
                : edit.forRule
                  ? 'Erstellen und auswählen'
                : after
                  ? 'Erstellen und verschieben'
                  : 'Erstellen'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
export function FolderMenu({
  counts,
  folder,
  pick,
  edit,
  rules,
  review,
  notify,
}: {
  counts: () => Map<number, MailCount>
  folder: number
  pick: (id: number) => void
  edit: (e: FolderEdit) => void
  rules: () => void
  review: () => void
  notify: (msg: string) => void
}) {
  const [open, toggle] = useState(false)
  const [hover, over] = useState<number>()
  const custom = useLetters((s) => s.folders)
  const totals = open ? counts() : undefined
  const nodes = tree(custom)
  const active = nodes.find((f) => f.id === folder)
  function choose(action: () => void) {
    toggle(false)
    action()
  }
  async function drop(e: DragEvent, parent: number) {
    e.preventDefault()
    over(undefined)
    const source = custom.find(
      (f) =>
        String(f.id) === e.dataTransfer.getData('application/x-bucko-folder'),
    )
    if (!source || source.parent === parent || source.id === parent) return
    try {
      await saveFolder({ ...source, parent })
      notify('Ordner verschoben')
    } catch {
      notify('Verschieben nicht möglich. Prüfe Ordnername und Hierarchie.')
    }
  }
  return (
    <div
      className="menu folderMenu"
      onKeyDown={(e) => {
        if (e.key === 'Escape') toggle(false)
      }}
    >
      <button
        type="button"
        title={active?.path}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <span>{active?.name || 'Posteingang'}</span>
        <ChevronDown />
      </button>
      {open && (
        <>
          <div className="curtain" onClick={() => toggle(false)} />
          <div className="options">
            {nodes.map((f) => (
              <div
                key={f.id}
                className={
                  'folderLine flex' +
                  (hover === f.id ? ' dropHere' : '') +
                  (f.id === folder ? ' activeFolder' : '')
                }
                draggable={f.id >= 6}
                onDragStart={(e) => {
                  e.dataTransfer.setData(
                    'application/x-bucko-folder',
                    String(f.id),
                  )
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onDragEnd={() => over(undefined)}
                onDragOver={(e) => {
                  if (canMoveTo(f.id)) {
                    e.preventDefault()
                    over(f.id)
                  }
                }}
                onDragLeave={() => over(undefined)}
                onDrop={(e) => {
                  if (canMoveTo(f.id)) void drop(e, f.id)
                }}
              >
                <button
                  type="button"
                  title={f.path}
                  aria-description={countDescription(totals?.get(f.id))}
                  style={{ paddingLeft: 12 + Math.min(f.depth, 6) * 14 }}
                  onClick={() => choose(() => pick(f.id))}
                >
                  {f.id >= 6 && <Folder />}
                  <span>{f.name}</span>
                  <MailCounter count={totals?.get(f.id)} />
                  {folder === f.id && <Check />}
                </button>
                {f.id >= 6 && (
                  <button
                    type="button"
                    className="folderEdit"
                    title="Ordner bearbeiten"
                    aria-label={f.name + ' bearbeiten'}
                    onClick={() =>
                      choose(() => edit({ item: f, parent: f.parent }))
                    }
                  >
                    <Pencil />
                  </button>
                )}
              </div>
            ))}
            {live && (
              <>
                <button
                  className="newFolder"
                  onClick={() =>
                    choose(() =>
                      edit({ parent: canMoveTo(folder) ? folder : 0 }),
                    )
                  }
                >
                  <Plus />
                  Ordner
                </button>
                <button onClick={() => choose(rules)}>Mailregeln</button>
                <button onClick={() => choose(review)}>
                  Import &amp; Zuordnung
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export type RowActions = {
  inbound?: number
  x: number
  y: number
  current: number
  unread?: boolean
  star?: boolean
  read?: () => void
  mark?: () => void
  connect?: () => void
  linked?: boolean
  move?: (id: number) => void
  senderRule?: () => void
  remove?: () => void
  restore?: () => void
  open?: () => void
}
export function RowMenu({
  actions: a,
  close,
  edit,
}: {
  actions: RowActions
  close: () => void
  edit: (e: FolderEdit) => void
}) {
  const [moving, show] = useState(false)
  const targets = useDestinations()
  function run(fn: () => void) {
    close()
    fn()
  }
  return (
    <Popup
      key={moving ? 'folders' : 'actions'}
      open
      anchorReference="anchorPosition"
      anchorPosition={{ left: a.x, top: a.y }}
      onClose={close}
      className="rowPopup"
      onContextMenu={(e) => {
        e.preventDefault()
        close()
      }}
      slotProps={{
        list: { 'aria-label': moving ? 'Zielordner' : 'Mailaktionen' },
      }}
    >
      {moving
        ? [
            <MenuItem key="back" onClick={() => show(false)}>
              <ChevronLeft />
              Zurück
            </MenuItem>,
            <Divider key="sep" />,
            ...targets.map((f) => (
              <MenuItem
                key={f.id}
                title={f.path}
                disabled={a.current === f.id}
                style={{ paddingLeft: 16 + Math.min(f.depth, 6) * 13 }}
                onClick={() => run(() => a.move?.(f.id))}
              >
                <Folder />
                <span>{f.name}</span>
                {a.current === f.id && <Check />}
              </MenuItem>
            )),
            <Divider key="line" />,
            <MenuItem
              key="add"
              onClick={() =>
                run(() =>
                  edit({
                    parent: canMoveTo(a.current) ? a.current : 0,
                    after: a.move,
                  }),
                )
              }
            >
              <FolderPlus />
              Neuer Ordner
            </MenuItem>,
          ]
        : [
            a.open && (
              <MenuItem key="open" onClick={() => run(a.open!)}>
                <ArrowRight />
                Öffnen
              </MenuItem>
            ),
            a.read && (
              <MenuItem key="read" onClick={() => run(a.read!)}>
                {a.unread ? <MailOpen /> : <Mail />}
                {a.unread ? 'Als gelesen markieren' : 'Als ungelesen markieren'}
              </MenuItem>
            ),
            a.mark && (
              <MenuItem key="mark" onClick={() => run(a.mark!)}>
                <Star />
                {a.star ? 'Markierung entfernen' : 'Markieren'}
              </MenuItem>
            ),
            a.connect && (
              <MenuItem key="connect" onClick={() => run(a.connect!)}>
                <Link2 />
                {a.linked ? 'Verbindungen verwalten' : 'Mit Verlauf verbinden'}
              </MenuItem>
            ),
            a.move && (
              <MenuItem key="move" onClick={() => show(true)}>
                <FolderInput />
                Verschieben
                <ChevronRight className="moreFolders" />
              </MenuItem>
            ),
            a.move && (
              <MenuItem
                key="archive"
                onClick={() => run(() => a.move?.(a.current === 3 ? 0 : 3))}
              >
                {a.current === 3 ? <Undo2 /> : <Archive />}
                {a.current === 3 ? 'Zurück in den Posteingang' : 'Archivieren'}
              </MenuItem>
            ),
            a.senderRule && (
              <MenuItem key="senderRule" onClick={() => run(a.senderRule!)}>
                <ListFilter />
                Absenderregel erstellen
              </MenuItem>
            ),
            a.restore && (
              <MenuItem key="restore" onClick={() => run(a.restore!)}>
                <Undo2 />
                Wiederherstellen
              </MenuItem>
            ),
            a.remove && <Divider key="end" />,
            a.remove && (
              <MenuItem
                key="remove"
                className="removeMail"
                onClick={() => run(a.remove!)}
              >
                <Trash2 />
                Löschen
              </MenuItem>
            ),
          ]}
    </Popup>
  )
}

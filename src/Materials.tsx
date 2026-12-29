import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import {
  FolderOpen,
  FileText,
  Music2,
  SlidersHorizontal,
  UploadCloud,
  Plus,
  Trash2,
  Check,
  ImageIcon,
  Sparkles,
} from 'lucide-react'
import { useDB, type Band } from './data'
import {
  type GalleryImage,
  loadLetters,
  useLetters,
  saveCover,
  fileURL,
  SmartLink,
} from './Correspondence'
import { AttachmentDownload } from './AttachmentDownload'
import { api, useServer, flushWorkspace } from './Workspace'
import {
  groups,
  locationFor,
  uploadMaterial,
  expandFiles,
  type Material,
  type Category,
  type useMaterials,
} from './materialFiles'
import type { Application } from './Press'
import { Dialog, Popover } from '@mui/material'
import { WindowClose } from './shared'
import './materials.css'

type KitPreview = {
  source: string
  ticket: string
  options: { name: string; size: number; thumbnail?: string }[]
}
const titles: Record<Category, string> = {
  photo: 'Bandfoto',
  logo: 'Logo',
  artwork: 'Artwork',
  bio: 'Bandtext',
  rider: 'Tech Rider',
  audio: 'Hörprobe',
  other: 'Datei',
}
function fileSize(bytes: number) {
  return bytes < 1048576
    ? Math.ceil(bytes / 1024) + ' KB'
    : (bytes / 1048576).toFixed(1).replace('.', ',') + ' MB'
}
function description(f: { name: string; size: number }) {
  return (
    (f.name.split('.').pop() || '').toUpperCase() + ' · ' + fileSize(f.size)
  )
}

export function Materials({
  kitAnchor,
  b,
  library,
  applications,
  onText,
  mailImages,
  showImage,
}: {
  kitAnchor: HTMLDivElement | null
  b: Band
  library: ReturnType<typeof useMaterials>
  mailImages: GalleryImage[]
  showImage: (index: number) => void
  applications: Application[]
  onText: (text: string, source: string, summary?: string) => void
}) {
  const { items, set, failure, retry } = library
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)

  const [expanded, expand] = useState('')
  const [anchor, anchorAt] = useState<HTMLElement | null>(null)
  const [pack, preview] = useState<KitPreview>()
  const [selected, select] = useState<number[]>([])
  const customCover = useLetters((s) => s.covers[b.group])
  const [adding, showAdd] = useState(false)
  const [askKit, ask] = useState<HTMLButtonElement | null>(null)
  const patch = useDB((s) => s.patch)
  const [deleting, confirm] = useState('')
  const [drag, over] = useState(false)
  const [busy, wait] = useState('')
  const [note, notify] = useState('')
  const [errors, warn] = useState<string[]>([])
  const endpoint = 'materials/' + b.group + '/'
  const url = (f: Material) => locationFor(b.group, f.id)
  const images = items.filter((f) => f.mime.startsWith('image/'))
  const config = useServer((s) => s.config)
  const ai = !!config?.configured && config.epk?.sort !== false
  const sources = applications
    .flatMap((a) => [
      ...a.files.map((f) => ({
        letter: a.id,
        part: f.part,
        url: '',
        web: false,
        label:
          f.name +
          ' · ' +
          (f.size / 1048576).toFixed(1).replace('.', ',') +
          ' MB',
        source: 'mail:' + a.id + ':' + f.part,
        suggestion: undefined,
      })),
      ...a.material
        .filter((m) => m.label === 'EPK')
        .map((l) => ({
          letter: a.id,
          part: undefined,
          url: l.url,
          web: !!l.web,
          suggestion: l.suggestion,
          label: new URL(l.url).hostname,
          source: l.web
            ? 'web:' + l.url
            : /^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/[\w-]{10,150}\/?(?:[?#]|$)/.test(
                  l.url,
                )
              ? 'google:' +
                a.id +
                ':' +
                new URL(l.url).pathname.split('/').filter(Boolean).pop()
              : 'drive:' + a.id,
        })),
    ])
    .filter(
      (x, i, all) =>
        all.findIndex((y) =>
          x.url ? x.url === y.url : x.source === y.source,
        ) === i,
    )
  const [job, start] = useState(0)
  const pendingSource = sources.find((s) => s.source === pack?.source)
  const selectedSize =
    pack?.options.reduce(
      (total, f, i) => total + (selected.includes(i) ? f.size : 0),
      0,
    ) || 0
  const canChoose =
    ai && config.epk?.cover !== false && !customCover && !b.approvedCover
  const pendingKit =
    config?.epk?.drive !== false &&
    sources.find(
      (s) =>
        s.suggestion &&
        !items.some((f) => f.source === s.source) &&
        !b.researchDecisions?.some((d) => d.source === 'kit:' + s.suggestion),
    )
  const importing = useRef(false)
  useEffect(() => {
    let active = true
    let timer: number
    async function poll() {
      try {
        const r = await api(endpoint + 'import')
        if (!active) return
        if (r.status === 'running') {
          importing.current = true
          wait(
            'Import läuft … ' + (r.added + r.duplicates) + ' Dateien geprüft',
          )
          timer = window.setTimeout(poll, 1600)
        } else if (r.status === 'select') {
          importing.current = false
          wait('')
          select([])
          preview(r)
        } else if (importing.current) {
          const data = await api('materials/' + b.group)
          if (!active) return
          importing.current = false
          set(data.items)
          wait('')

          if (r.status === 'done') {
            if (r.cover === 'saved') void loadLetters().catch(() => {})
            if (r.photoFailed || r.cover === 'failed')
              warn([
                r.photoFailed
                  ? 'PDF übernommen. Die Bildprüfung ist fehlgeschlagen.'
                  : 'Bandfoto konnte nicht automatisch ausgewählt werden.',
              ])
            notify(
              [
                r.added + ' importiert',
                r.cover === 'saved' ? 'KI-Bandbild gesetzt' : '',
                r.duplicates ? r.duplicates + ' schon vorhanden' : '',
                r.skipped ? r.skipped + ' übersprungen' : '',
              ]
                .filter(Boolean)
                .join(' · '),
            )
          } else
            warn([
              'Import nicht möglich. Prüfe die Freigabe oder lade die Dateien direkt hoch.',
            ])
        }
      } catch {
        if (active && importing.current) {
          importing.current = false
          wait('')
          warn(['Status nicht verfügbar. Öffne das Profil erneut.'])
        }
      }
    }
    void poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [b.group, job])
  async function discard() {
    if (!pack || busy) return
    try {
      await api(endpoint + 'import', { discard: pack.ticket })
    } catch {}
    preview(undefined)
    select([])
  }
  async function importKit(
    source: (typeof sources)[number],
    choice?: KitPreview,
  ) {
    if (busy) return
    showAdd(false)
    wait('Pressekit wird gelesen …')
    notify('')
    warn([])
    try {
      await flushWorkspace()
      await api(endpoint + 'import', {
        letter: source.letter,
        part: source.part,
        url: source.url,
        allowGoogle: source.source.startsWith('google:'),
        allowWeb: source.web,
        ...(choice
          ? { ticket: choice.ticket, selection: selected }
          : { prepare: !!source.url }),
      })
      preview(undefined)
      importing.current = true
      start((n) => n + 1)
    } catch {
      if (choice)
        await api(endpoint + 'import', { discard: choice.ticket }).catch(
          () => {},
        )
      preview(undefined)
      wait('')
      warn([
        choice
          ? 'Auswahl abgelaufen oder nicht mehr verfügbar. Bitte erneut freigeben.'
          : 'Import konnte nicht gestartet werden. Prüfe die KI-Rechte in den Einstellungen.',
      ])
    }
  }
  async function choosePhoto() {
    wait('KI wählt ein Bandfoto …')
    try {
      const result = await api(endpoint + 'cover', {})
      if (result.cover === 'saved') {
        await loadLetters()
        notify('KI-Bandbild gesetzt')
      } else if (result.cover === 'unsuitable')
        notify('Kein geeignetes Bandfoto erkannt.')
      else if (result.cover === 'failed') throw Error()
    } catch {
      warn((list) => [
        ...list,
        'KI-Auswahl nicht verfügbar. Du kannst das Bandbild selbst festlegen.',
      ])
    } finally {
      wait('')
    }
  }
  async function add(selected: File[]) {
    if (!selected.length || busy) return
    notify('')
    warn([])
    showAdd(false)
    wait('Dateien werden vorbereitet …')
    try {
      const { entries, skipped } = await expandFiles(selected)
      await flushWorkspace()
      let added = 0,
        duplicates = 0,
        fallback = 0
      let hasPhoto = false
      const failed = skipped.map((n) => n + ' · Format oder Größe')
      for (const [i, file] of entries.entries()) {
        wait(i + 1 + ' / ' + entries.length + ' · ' + file.name)
        try {
          const { item, duplicate, photo, photoFailed } = await uploadMaterial(
            b.group,
            file,
            ai,
          )
          if (
            photo ||
            (item.category === 'photo' &&
              item.mime.startsWith('image/') &&
              !duplicate)
          )
            hasPhoto = true
          if (photo) {
            added++
            retry()
          }
          if (photoFailed)
            failed.push(
              file.name + ' · PDF übernommen, Bildprüfung fehlgeschlagen',
            )
          if (duplicate) duplicates++
          else added++
          if (item.method === 'fallback') fallback++
          set((list) => [item, ...list.filter((f) => f.id !== item.id)])
        } catch {
          failed.push(file.name + ' · Upload fehlgeschlagen')
        }
      }
      notify(
        [
          added + ' hinzugefügt',
          duplicates ? duplicates + ' schon vorhanden' : '',
          fallback ? fallback + ' ohne KI sortiert' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      )
      warn(failed)
      if (hasPhoto && canChoose) await choosePhoto()
    } catch (e) {
      warn([
        e instanceof Error && e.message.includes('150 MB')
          ? e.message
          : 'Import fehlgeschlagen. Prüfe das ZIP oder wähle die Dateien einzeln aus.',
      ])
    } finally {
      wait('')
    }
  }
  async function change(f: Material, category?: Category) {
    wait('Speichern …')
    warn([])
    notify('')
    try {
      const r = await api(
        endpoint + f.id,
        category
          ? { category }
          : {
              remove: true,
              ...(f.category === 'bio' &&
                /\.pdf$/i.test(f.name) && { keepInfo: true }),
            },
      )
      set((list) =>
        category
          ? list.map((x) => (x.id === f.id ? r.item : x))
          : list.filter((x) => x.id !== f.id),
      )
      if (!category) {
        expand('')
        void loadLetters().catch(() => {})
      }
      confirm('')
    } catch {
      confirm('')
      expand('')
      warn(['Änderung konnte nicht gespeichert werden.'])
    } finally {
      wait('')
    }
  }
  async function cover(f: Material) {
    wait('Bandbild wird gespeichert …')
    warn([])
    notify('')
    try {
      await flushWorkspace()
      const r = await fetch(url(f) + '/preview')
      if (!r.ok) throw Error()
      await saveCover(b.group, await r.blob())
      expand('')
      await loadLetters()
      notify('Bandbild gespeichert')
    } catch {
      warn(['Bild konnte nicht übernommen werden.'])
    } finally {
      wait('')
    }
  }
  function choose(input: HTMLInputElement) {
    void add(Array.from(input.files || []))
    input.value = ''
  }
  return (
    <section className="materialPanel">
      {kitAnchor &&
        pendingKit &&
        createPortal(
          <button
            className="flex"
            aria-haspopup="dialog"
            aria-expanded={!!askKit}
            disabled={!!busy}
            onClick={(e) => ask(e.currentTarget)}
          >
            <Sparkles />
            {busy ? 'Import läuft …' : 'Pressekit gefunden'}
          </button>,
          kitAnchor,
        )}
      {pendingKit && (
        <Popover
          open={!!askKit}
          anchorEl={askKit}
          onClose={() => ask(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            paper: {
              className: 'profilePop artistSources kitConsent',
              role: 'dialog',
              'aria-label': 'Zugriff auf Pressekit',
            },
          }}
        >
          <WindowClose run={() => ask(null)} label="Freigabe schließen" />
          <h3>Pressekit gefunden</h3>
          <p>
            Die KI hat für {b.name} einen Hinweis auf Pressematerial gefunden.
            Darf Bucko den Ordner auf{' '}
            <a target="_blank" rel="noopener noreferrer" href={pendingKit.url}>
              {pendingKit.label} ↗
            </a>{' '}
            einmalig lesen?
          </p>
          <small>
            Bucko lädt die Dateien für fünf Minuten zur Auswahl. Nur ausgewählte
            Dateien werden gespeichert.{' '}
            {ai || (config?.configured && config.epk?.summary !== false)
              ? 'OpenAI wertet sie gemäß deinen KI-Einstellungen aus.'
              : 'Die KI-Auswertung ist deaktiviert.'}
          </small>
          <div className="flex between">
            <button
              onClick={() => {
                ask(null)
                patch(
                  b.id,
                  {
                    researchDecisions: [
                      ...(b.researchDecisions || []),
                      {
                        source: 'kit:' + pendingKit.suggestion,
                        accepted: false,
                        links: [],
                        genres: [],
                        city: '',
                        alias: 'Hinweis auf Pressekit · ' + pendingKit.label,
                      },
                    ],
                  },
                  'Pressekit-Hinweis ausgeblendet',
                )
              }}
            >
              Ausblenden
            </button>
            <button
              className="btn primary"
              disabled={!!busy}
              onClick={() => {
                ask(null)
                void importKit(pendingKit)
              }}
            >
              Freigeben und auswählen
            </button>
          </div>
        </Popover>
      )}
      <div className="materialHead">
        <h3>
          Material <span>{items.length + mailImages.length}</span>
        </h3>
        <button
          className="flex"
          aria-label="Material hinzufügen"
          onClick={() => showAdd(true)}
        >
          <Plus /> Hinzufügen
        </button>
      </div>
      <Dialog
        className="dialog addMaterial"
        open={adding}
        fullWidth
        maxWidth="xs"
        onClose={() => showAdd(false)}
      >
        <WindowClose run={() => showAdd(false)} />
        <div className="form">
          <h2>Material hinzufügen</h2>
          <div
            className={'materialDrop' + (drag ? ' dragging' : '')}
            onDragOver={(e) => {
              e.preventDefault()
              over(true)
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                over(false)
            }}
            onDrop={(e) => {
              e.preventDefault()
              over(false)
              void add(Array.from(e.dataTransfer.files))
            }}
          >
            <input
              hidden
              ref={files}
              type="file"
              multiple
              onChange={(e) => choose(e.target)}
              aria-label="Materialdateien"
            />
            <input
              hidden
              ref={folder}
              type="file"
              multiple
              {...{ webkitdirectory: '' }}
              onChange={(e) => choose(e.target)}
              aria-label="Presseordner"
            />
            <button
              className="materialAdd"
              disabled={!!busy}
              onClick={() => files.current?.click()}
            >
              <UploadCloud /> Material hochladen
            </button>
            <span>Dateien oder ZIP hier ablegen</span>
            <button
              className="materialFolder"
              disabled={!!busy}
              onClick={() => folder.current?.click()}
            >
              <FolderOpen /> Ordner auswählen
            </button>
          </div>

          {sources.length > 0 && <h3>Aus Bewerbung übernehmen</h3>}
          {sources.map((s) => {
            const google = s.source.startsWith('google:')
            const allowed = s.url
              ? config?.epk?.drive !== false
              : config?.epk?.mail !== false
            const supported =
              !s.url ||
              s.web ||
              google ||
              /^https:\/\/drive\.proton\.me\/urls\/[a-z0-9_-]+\/?#[a-z0-9_-]+$/i.test(
                s.url,
              )
            const imported = items.some((f) => f.source === s.source)
            return (
              <div key={s.url || s.source} className="epkSource">
                <div>
                  <strong>
                    {google
                      ? 'Pressekit auf Google Drive'
                      : s.web
                        ? 'Pressekit auf der Bandwebsite'
                        : s.url
                          ? 'Externes Pressekit'
                          : 'PDF aus der Bewerbung'}
                  </strong>
                  <a
                    href={s.url || fileURL(s.letter, s.part!)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {s.label} ↗
                  </a>
                </div>
                {supported && !!s.url && allowed && (
                  <small>
                    Einmalig zur Auswahl laden. Nur ausgewählte Dateien werden
                    gespeichert.{' '}
                    {ai || (config?.configured && config.epk?.summary !== false)
                      ? 'OpenAI wertet das Material gemäß deinen KI-Einstellungen aus.'
                      : 'Die KI-Auswertung ist deaktiviert.'}
                  </small>
                )}
                {supported && allowed ? (
                  <button
                    className="btn"
                    disabled={!!busy}
                    onClick={() => importKit(s)}
                  >
                    {imported ? <Check /> : <FileText />}
                    {s.url
                      ? imported
                        ? 'Erneut freigeben und auswählen'
                        : 'Freigeben und auswählen'
                      : imported
                        ? 'Erneut prüfen'
                        : 'PDF importieren'}
                  </button>
                ) : (
                  <small>
                    {supported
                      ? 'Import unter „KI & Routinen“ deaktiviert'
                      : 'Dateien herunterladen und hier hochladen.'}
                  </small>
                )}
              </div>
            )
          })}
        </div>
      </Dialog>
      {!items.length && !mailImages.length && !failure && !busy && (
        <button className="emptyMaterial" onClick={() => showAdd(true)}>
          {sources.length
            ? 'Gefundenes Pressematerial ansehen'
            : 'Fotos, Texte oder Rider hinzufügen'}
        </button>
      )}
      {failure && <button onClick={retry}>Material erneut laden</button>}
      {(busy || note) && (
        <div className="materialNote" role="status">
          {busy || note}
        </div>
      )}
      {errors.length > 0 && (
        <details className="materialErrors" open>
          <summary>{errors.length} nicht übernommen</summary>
          {errors.map((e, i) => (
            <div key={i}>{e}</div>
          ))}
        </details>
      )}
      <div className="materialGrid">
        {Object.keys(groups).flatMap((key) =>
          items
            .filter((f) => f.category === key)
            .map((f) => {
              const i = images.indexOf(f)
              const open = f.id === expanded
              function toggle(e: React.MouseEvent<HTMLButtonElement>) {
                anchorAt(e.currentTarget)
                expand(open ? '' : f.id)
                confirm('')
              }
              return (
                <div key={f.id} className="materialTile">
                  <button
                    className="tileMain"
                    title={f.name}
                    aria-label={
                      (i >= 0 ? 'Bild öffnen · ' : 'Datei anzeigen · ') + f.name
                    }
                    onClick={(e) => (i >= 0 ? showImage(i) : toggle(e))}
                  >
                    <span className="tileImage">
                      {i >= 0 ? (
                        <img
                          src={url(f) + '/preview'}
                          alt=""
                          loading="lazy"
                          className={key === 'photo' ? 'tilePhoto' : ''}
                        />
                      ) : key === 'audio' ? (
                        <Music2 />
                      ) : (
                        <FileText />
                      )}
                    </span>
                    <strong>
                      {f.category === 'bio' &&
                      /epk|press[ _-]?kit/i.test(f.name)
                        ? 'Pressekit'
                        : titles[f.category]}
                    </strong>
                    <small>{description(f)}</small>
                  </button>
                  <button
                    className="materialMore"
                    aria-label={'Zuordnung · ' + f.name}
                    title={'Zuordnung · ' + f.name}
                    aria-expanded={open}
                    onClick={toggle}
                  >
                    <SlidersHorizontal />
                  </button>
                  <button
                    className="materialMore tileTrash"
                    type="button"
                    disabled={!!busy}
                    title="Datei entfernen"
                    aria-label={'Datei entfernen · ' + f.name}
                    onClick={() => confirm(f.id)}
                  >
                    <Trash2 />
                  </button>
                </div>
              )
            }),
        )}
        {mailImages.map((f, i) => (
          <div className="materialTile" key={f.href}>
            <button
              className="tileMain"
              title={f.name}
              onClick={() => showImage(images.length + i)}
              aria-label={'Bild öffnen · ' + f.name}
            >
              <span className="tileImage">
                <img loading="lazy" src={f.src} alt="" className="mailPhoto" />
              </span>
              <strong>
                {/logo/i.test(f.name)
                  ? 'Logo'
                  : /plakat|poster|flyer/i.test(f.name)
                    ? 'Plakat'
                    : /bandfoto|bandphoto|pressefoto/i.test(f.name)
                      ? 'Bandfoto'
                      : /^(image|img|bild)[\d\s_()\-]*\./i.test(f.name)
                        ? 'Bild ' + (i + 1)
                        : f.name}
              </strong>
              <small>{description(f)}</small>
            </button>
          </div>
        ))}
      </div>
      {items
        .filter((f) => f.id === expanded)
        .map((f) => {
          const key = f.category
          const image = images.indexOf(f)
          const kinds =
            f.kinds ??
            (Object.keys(groups) as Category[]).filter(
              (k) =>
                (k !== 'photo' || image >= 0) &&
                (k !== 'audio' || key === 'audio'),
            )
          return (
            <Popover
              key={f.id}
              open={!!anchor}
              anchorEl={anchor}
              onClose={() => expand('')}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
              transformOrigin={{ vertical: 'top', horizontal: 'right' }}
              slotProps={{
                paper: {
                  className: 'profilePop materialSettings',
                  role: 'dialog',
                  'aria-label': 'Material bearbeiten',
                },
              }}
            >
              <WindowClose
                run={() => expand('')}
                label="Bearbeitung schließen"
              />
              <div className="materialEdit">
                <div className="flex between">
                  <strong>{f.name}</strong>
                  <AttachmentDownload href={url(f)} file={f}>
                    <span>Herunterladen</span>
                  </AttachmentDownload>
                </div>
                <label>
                  Einordnen als
                  <select
                    aria-label={'Einordnen als · ' + f.name}
                    disabled={
                      !!busy || (kinds.length === 1 && kinds.includes(key))
                    }
                    value={key}
                    onChange={(e) => change(f, e.target.value as Category)}
                  >
                    {!kinds.includes(key) && (
                      <option value={key} disabled>
                        Bitte neu einordnen
                      </option>
                    )}
                    {kinds.map((k) => (
                      <option key={k} value={k}>
                        {groups[k]}
                      </option>
                    ))}
                  </select>
                </label>
                {f.name.toLowerCase().endsWith('.pdf') &&
                  !f.excerpt &&
                  !f.links?.length && (
                    <small>
                      Keine Textebene oder Links lesbar. Das Original ist als
                      Download verfügbar.
                    </small>
                  )}
                {f.summary && (
                  <div className="kitSummary">
                    <strong>KI-Kurzprofil</strong>
                    <p>{f.summary}</p>
                  </div>
                )}
                {!!f.links?.length && (
                  <div className="kitLinks">
                    <strong>Links im PDF</strong>
                    {f.links.map((url) => (
                      <SmartLink key={url} item={{ url, text: url }} />
                    ))}
                  </div>
                )}
                {f.excerpt && (
                  <>
                    <details>
                      <summary>Textvorschau</summary>
                      <p>{f.excerpt}</p>
                    </details>
                    <button
                      disabled={!!busy}
                      onClick={() => {
                        expand('')
                        onText(f.excerpt, f.name, f.summary ?? undefined)
                      }}
                    >
                      <FileText />
                      Als Bandinfo prüfen
                    </button>
                  </>
                )}
                {image >= 0 && (
                  <button disabled={!!busy} onClick={() => cover(f)}>
                    <ImageIcon />
                    Als Bandbild verwenden
                  </button>
                )}
                {canChoose && image >= 0 && f.category === 'photo' && (
                  <button
                    disabled={!!busy}
                    onClick={() => {
                      expand('')
                      void choosePhoto()
                    }}
                  >
                    <Sparkles />
                    KI wählt ein Profilbild aus allen Bandfotos
                  </button>
                )}
                <button
                  className="materialRemove"
                  disabled={!!busy}
                  onClick={() => {
                    expand('')
                    confirm(f.id)
                  }}
                >
                  <Trash2 />
                  Datei entfernen
                </button>
              </div>
            </Popover>
          )
        })}
      {items
        .filter((f) => f.id === deleting)
        .map((f) => (
          <Dialog
            key={f.id}
            open
            className="dialog"
            maxWidth="xs"
            fullWidth
            onClose={() => !busy && confirm('')}
          >
            <WindowClose run={() => !busy && confirm('')} />
            <div className="form removeFile">
              <h2>Datei entfernen?</h2>
              <p>
                <strong>{f.name}</strong> wird endgültig aus dem Material von{' '}
                {b.name} gelöscht. Originale in Mails oder externen Ordnern
                bleiben erhalten.{' '}
                {f.category === 'bio' && /\.pdf$/i.test(f.name)
                  ? 'Übernommene Bandinfos, bestätigte Links und separat gespeicherte Bandfotos bleiben im Profil.'
                  : f.mime.startsWith('image/') &&
                    'Wenn das Bild als KI-Cover dient, wird das Cover ebenfalls entfernt.'}
              </p>
              <div className="flex between">
                <button disabled={!!busy} onClick={() => confirm('')}>
                  Abbrechen
                </button>
                <button
                  className="btn deleteFile"
                  disabled={!!busy}
                  onClick={() => change(f)}
                >
                  <Trash2 />
                  Löschen
                </button>
              </div>
            </div>
          </Dialog>
        ))}
      {pack && (
        <Dialog
          open
          className="dialog"
          maxWidth="xs"
          fullWidth
          onClose={() => void discard()}
        >
          <WindowClose run={() => void discard()} />
          <div className="form chooseFiles">
            <h2>Dateien auswählen</h2>
            <p>{b.name} · Vorschau für fünf Minuten</p>
            <button
              type="button"
              className="selectFiles"
              disabled={!!busy}
              onClick={() =>
                select(
                  selected.length === pack.options.length
                    ? []
                    : pack.options.map((_, i) => i),
                )
              }
            >
              {selected.length === pack.options.length
                ? 'Auswahl aufheben'
                : 'Alle auswählen'}
            </button>
            {selectedSize > 0 && (
              <small className="kitBytes">
                {fileSize(selectedSize)} ausgewählt
              </small>
            )}
            <div className="kitChoices">
              {pack.options.map((f, i) => (
                <label key={i}>
                  <input
                    type="checkbox"
                    disabled={!!busy}
                    checked={selected.includes(i)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selected, i]
                          : selected.filter((v) => v !== i),
                      )
                    }
                  />
                  {f.thumbnail ? (
                    <img alt="" src={'data:image/jpeg;base64,' + f.thumbnail} />
                  ) : (
                    <FileText />
                  )}
                  <span>
                    {f.name}
                    <small>{description(f)}</small>
                  </span>
                </label>
              ))}
            </div>
            <div className="flex between">
              <button disabled={!!busy} onClick={() => void discard()}>
                Abbrechen
              </button>
              <button
                className="btn primary"
                disabled={!selected.length || !!busy || !pendingSource}
                onClick={() => pendingSource && importKit(pendingSource, pack)}
              >
                {selected.length
                  ? selected.length + ' importieren'
                  : 'Importieren'}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  )
}

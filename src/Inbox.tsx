import { useState, useEffect, useRef } from 'react'
import { Dialog } from '@mui/material'
import { City, MailTag, tagName, organize, MailRules, SenderRule } from './MailOrganization'
import {
  FolderMenu,
  FolderEditor,
  RowMenu,
  folderLabel,
  type FolderEdit,
  type RowActions,
} from './Folders'
import { DiscardDraft } from './MailDecision'
import { ThreadLink } from './ThreadLink'
import { BandCheck } from './BandCheck'
import { BandName } from './BandContact'
import { RestoreBand } from './BandRemoval'
import { Genres } from './Genres'
import { live } from './mode'
import {
  Archive,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  CalendarCheck,
  CalendarClock,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FileText,
  Forward,
  History,
  Mail,
  MailOpen,
  MapPin,
  Paperclip,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  MessageSquareReply,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Search,
  X,
  Star,
  Trash2,
  Undo2,
  Users,
} from 'lucide-react'
import { api, refresh, categories, useServer, type Entry } from './Workspace'
import { ContactBook } from './Contacts'
import {
  emptyDraft,
  type Band,
  pretty,
  kinds,
  today,
  useDB,
  type Draft,
  states,
} from './data'
import {
  Icon,
  Rating,
  Status,
  Tag,
  Menu,
  type Actions,
  type MailCount,
} from './shared'
import { matchArtist, calendarArtist } from './Bands'
import {
  Conversation,
  replyDraft,
  forwardDraft,
  replyTarget,
  SourceMail,
  loadLetters,
  type Thread,
  BandLinks,
  BandRuleTags,
  uniqueTags,
  CoverPicker,
  useLetters,
  useUnread,
  statusOf,
  fileURL,
} from './Correspondence'
import { Photo, Player } from './Player'
import { visibleCc } from './mailCc'

function MailCc({
  message,
  thread,
  own,
  primary,
}: {
  message: Thread['messages'][number]
  thread: Thread
  own?: string
  primary?: string
}) {
  if (!message.ccList?.length) return null
  const people = visibleCc(message, thread, own, primary)
  if (!people.length) return null
  const title = people
    .map(({ email, name }) => (name === email ? email : `${name} <${email}>`))
    .join(', ')
  return (
    <div className="mailCc" title={title}>
      <span>Cc</span>
      <bdi>{people.map((p) => p.name).join(', ')}</bdi>
    </div>
  )
}

function MailDate({ thread: t }: { thread?: Thread }) {
  const { artists, events } = useDB()
  if (!t || t.trashed) return null
  const h = t.hint
  const artist = h && calendarArtist(artists, events, h)
  const slot = events.find(
    (e) =>
      t.messages.some((m) => m.id === e.sourceThread) ||
      (e.sourceMail && t.messages.some((m) => m.id === e.sourceMail)) ||
      (h &&
        artist &&
        e.date === h.date &&
        artists[e.band]?.group === artist.group),
  )
  const blocked =
    ['spam', 'done', 'cancellation'].includes(t.tag || '') ||
    t.verdict?.status === 'cancelled'
  const dates = blocked
    ? []
    : [...new Set(t.mailDates?.filter((d) => d >= today))].sort()
  const date = slot?.date || h?.date || dates[0]
  if (!date) return null
  const warning = !slot && !!(h?.caution || h?.inferred)
  const Glyph =
    slot?.kind === 2
      ? CalendarCheck
      : warning
        ? CalendarClock
        : slot || h
          ? CalendarDays
          : CalendarRange
  const status = slot
    ? 'Kalender · ' + kinds[slot.kind]
    : h?.caution
      ? 'Vorbehalt prüfen'
      : h?.inferred
        ? 'Jahr prüfen'
        : h
          ? 'Terminvorschlag'
          : 'In der Mail erwähnt'
  const label =
    status + ' · ' + (slot || h ? pretty(date) : dates.map(pretty).join(', '))
  return (
    <span
      className="mailDate"
      data-tone={
        warning
          ? 'warning'
          : slot?.kind === 2
            ? 'confirmed'
            : slot
              ? 'saved'
              : h
                ? 'idea'
                : 'mentioned'
      }
      title={label}
      aria-label={label}
    >
      <Glyph />
      {date.slice(8, 10)}.{date.slice(5, 7)}.
      {!slot && !h && dates.length > 1 ? ' +' + (dates.length - 1) : ''}
    </span>
  )
}

export function Inspector({
  b,
  a,
  profile = false,
}: {
  b: Band
  a: Actions
  profile?: boolean
}) {
  const { events, patch, artists } = useDB()
  const [history, show] = useState(false)
  const catalog = useLetters()
  const thread = catalog.inbox.get(b.receivedId || 0)
  if (b.deleted)
    return (
      <aside className="inspector" id={profile ? undefined : 'mail-inspector'}>
        <div className="inside">
          <h3>{b.name}</h3>
          <p className="muted">Bandprofil im Papierkorb</p>
          <RestoreBand band={b} />
        </div>
      </aside>
    )
  const dates = events
    .filter((s) => artists[s.band]?.group === b.group)
    .sort((a, b) => a.date.localeCompare(b.date))
  return (
    <aside className="inspector" id={profile ? undefined : 'mail-inspector'}>
      <div className="coverWrap">
        <button
          className="portrait"
          tabIndex={profile ? -1 : 0}
          onClick={() => a.profile(b.id)}
          title="Bandprofil öffnen"
        >
          <Photo id={b.id} />
          <span className="expand">
            <ArrowUpRight />
          </span>
          {!live && (
            <span className="caption">
              <strong>{b.name}</strong>
              <span>
                <MapPin />
                {b.city}
              </span>
            </span>
          )}
        </button>
        {live && (
          <>
            <BandName key={'name' + b.id} band={b} />
            <City key={b.id} band={b} />
            <CoverPicker b={b} />
          </>
        )}
      </div>
      {profile && (
        <div className="kit">
          <h3>Electronic Press Kit</h3>
          <p>
            {b.name}
            {b.city ? ' aus ' + b.city : ''}
            <br />
            {b.sender} · {b.email}
          </p>
          <Player band={b} />
          <div className="flex pair">
            {!b.manual && (
              <button className="btn" onClick={() => a.select(b.id)}>
                <Mail />
                Zur Mail
              </button>
            )}
            <button
              className="btn primary"
              disabled={!b.email}
              onClick={() => a.compose('reply', b.id)}
            >
              {b.manual ? 'Nachricht schreiben' : 'Antworten'}
            </button>
          </div>
        </div>
      )}
      <div className="inside">
        {live && b.automatic && (
          <button
            className="flag"
            onClick={() =>
              patch(b.id, { automatic: false }, 'KI-Zuordnung bestätigt')
            }
          >
            KI-Zuordnung bestätigen
          </button>
        )}
        {!profile && live && (
          <>
            <BandCheck thread={thread} />
            <BandLinks b={b} />
          </>
        )}

        {live && <BandRuleTags band={b} />}
        <Genres b={b} />
        <div className="flex between">
          <span className="muted">Bewertung</span>
          <Rating b={b} />
        </div>
        <section>
          <div className="flex between">
            <h3>Booking</h3>
            <Icon label="Verlauf" run={() => show(!history)} active={history}>
              <History />
            </Icon>
          </div>
          {history && (
            <div className="history">
              {b.history.length
                ? b.history.map((x, i) => <p key={i}>{x}</p>)
                : 'Noch keine Änderungen.'}
            </div>
          )}
          <div className="flex between statusRow">
            <span className="muted">Status</span>
            <Status b={b} />
          </div>
          <div className="hint">
            <Sparkles />{' '}
            {dates.some((s) => s.kind !== 0) ? 'Termine' : 'Terminvorschläge'}
          </div>
          {live &&
            b.dates
              .filter((date) => !dates.some((s) => s.date === date))
              .map((date) => (
                <button
                  className="date"
                  key={date}
                  onClick={() => a.plan(date, undefined, b.id)}
                >
                  <Plus />
                  {pretty(date)} · Mailvorschlag
                </button>
              ))}
          {!dates.length && (!live || !b.dates.length) && (
            <p className="muted">Keine Termine geplant</p>
          )}
          {dates.map((slot) => {
            const other =
              events.find(
                (e) => e.date === slot.date && e.band !== b.id && e.kind === 2,
              ) ??
              events.find(
                (e) => e.date === slot.date && e.band !== b.id && e.kind === 1,
              )
            const name =
              slot.kind === 2
                ? 'Bestätigt'
                : slot.kind === 1
                  ? 'Vorgemerkt'
                  : other?.kind === 2
                    ? 'Belegt'
                    : other
                      ? 'Option'
                      : 'Frei'
            return (
              <button
                className="date"
                key={slot.id}
                onClick={() => a.plan(slot.date, slot.id, b.id)}
                title={
                  other
                    ? 'Auch geplant: ' + artists[other.band].name
                    : 'Termin bearbeiten'
                }
              >
                <CalendarDays />
                {pretty(slot.date)}
                <span className={'availability ' + name}>{name}</span>
                <ChevronRight />
              </button>
            )
          })}
          <button
            className="btn full"
            onClick={() => a.plan(undefined, undefined, b.id)}
          >
            <Plus />
            Termin planen
          </button>
        </section>
        <section>
          <h3>Interne Notizen</h3>
          <textarea
            className="note"
            aria-label="Interne Notizen"
            placeholder="Notiz hinzufügen …"
            value={b.note}
            onChange={(e) => patch(b.id, { note: e.target.value })}
          />
        </section>
      </div>
    </aside>
  )
}

function ThreadActions({
  answered,
  reply,
  forward,
}: {
  answered?: number
  reply: () => void
  forward: () => void
}) {
  return (
    <div className="threadActions flex">
      <button
        type="button"
        className="flex"
        aria-label={
          answered ? 'Im Verlauf weiterschreiben' : 'Auf diese Mail antworten'
        }
        onClick={reply}
      >
        <MessageSquareReply />
        {answered ? 'Weiterschreiben' : 'Antworten'}
      </button>
      <button
        type="button"
        className="flex"
        aria-label="Diese Mail weiterleiten"
        title="Weiterleiten"
        onClick={forward}
      >
        <Forward />
        <span>Weiterleiten</span>
      </button>
    </div>
  )
}
function Letter({ b, a, match }: { b: Band; a: Actions; match?: number }) {
  const [detail, toggle] = useState(false)
  const catalog = useLetters()
  const thread = catalog.inbox.get(b.receivedId ?? 0)
  const answered = replyTarget(
    catalog,
    b.originalEmail || b.email,
    b.receivedId,
  )?.answeredBy
  return (
    <div className="letter enter">
      <Conversation
        thread={thread}
        actions={
          <ThreadActions
            answered={answered}
            reply={() => a.compose('reply', b.id)}
            forward={() => a.compose('forward', b.id)}
          />
        }
        match={match}
        focus={thread?.messages.find((m) => m.inbound === b.receivedId)?.id}
        fallback={
          <>
            <h1>{b.subject}</h1>
            <div className="flex sender">
              <span className="avatar">
                {b.sender
                  .split(' ')
                  .map((x) => x[0])
                  .join('')}
              </span>
              <div className="senderName">
                <strong>{b.sender}</strong> <span>&lt;{b.email}&gt;</span>
                <button className="flex" onClick={() => toggle(!detail)}>
                  An mich <ChevronDown />
                </button>
              </div>
              <span className="when">
                {b.time.includes(':') ? 'Heute, ' : ''}
                {b.time}
              </span>
            </div>
            {detail && (
              <div className="details">
                Von {b.email}
                <br />
                An {b.to}
              </div>
            )}
            <p className="mailbody">
              {b.body
                .split(/(1[56]\. (?:oder )?(?:Oktober 2027)?)/g)
                .map((t, i) => (i % 2 ? <strong key={i}>{t}</strong> : t))}
            </p>
          </>
        }
      />
      {!live && <Player band={b} />}
      <div className="actions flex">
        <button className="attachment" onClick={() => a.profile(b.id)}>
          <FileText />{' '}
          {live ? 'Bandprofil' : b.name.replaceAll(' ', '_') + '_EPK'}{' '}
          <ArrowUpRight />
        </button>
        <span className="grow" />
        <Icon
          label={answered ? 'Weiterschreiben' : 'Antworten'}
          run={() => a.compose('reply', b.id)}
        >
          <MessageSquareReply />
        </Icon>
        <Icon label="Weiterleiten" run={() => a.compose('forward', b.id)}>
          <Forward />
        </Icon>
      </div>
    </div>
  )
}

function DraftMarker({ items }: { items?: Draft[] }) {
  if (!items?.length) return null
  return (
    <SquarePen
      className="draftMarker"
      role="img"
      aria-label="Entwurf vorhanden"
    >
      <title>Entwurf vorhanden</title>
    </SquarePen>
  )
}
function DraftLinks({
  items,
  edit,
}: {
  items?: Draft[]
  edit: (d: Draft) => void
}) {
  if (!items?.length) return null
  return (
    <div className="draftLinks">
      {items.length === 1 ? (
        <button
          className="flex"
          title="Entwurf öffnen"
          aria-label="Entwurf öffnen"
          onClick={() => edit(items[0])}
        >
          <SquarePen />
          <span>Entwurf</span>
        </button>
      ) : (
        <Menu
          label="Entwürfe öffnen"
          title={
            <>
              <SquarePen />
              {items.length}
            </>
          }
          items={items.map((d, i) => [
            i + 1 + ' · ' + (d.subject || d.to || 'Ohne Betreff'),
            () => edit(d),
          ])}
        />
      )}
    </div>
  )
}
function MailPreview({ text }: { text: string }) {
  return <p className="mailExcerpt">{text || 'Kein Nachrichtentext'}</p>
}
function localPreview(text: string) {
  const body = text.trim()
  const opening = body.split(/\n\s*\n/)[0]
  return (
    opening.length < 50 &&
    /^(hallo|hi|hoi|hey|liebe|moin|guten)\b/i.test(opening)
      ? body.slice(opening.length).trim() || body
      : body
  ).replace(/\s+/g, ' ')
}

const inspectorKey = 'bucko.inbox.inspectorClosed'

export function Inbox({
  inboxPage,
  incoming,
  sentId,
  review,
  count,
  context,
  a,
  id,
  folder,
  change,
  edit,
  open,
  back,
}: {
  inboxPage: React.RefObject<{ version: number; rows: Entry[] } | null>
  context: (id?: number) => void
  sentId: number
  incoming: (id: number, sent?: number) => void
  review: (e?: Entry) => void
  count: number
  a: Actions
  id: number
  folder: number
  change: (f: number) => void
  edit: (d: Draft) => void
  open: boolean
  back: () => void
}) {
  const { artists, patch, drafts } = useDB()
  const [inspectorClosed, setInspectorClosed] = useState(() => {
    try {
      return localStorage.getItem(inspectorKey) === 'true'
    } catch {
      return false
    }
  })
  const toggleLabel = inspectorClosed ? 'Seitenleiste einblenden' : 'Seitenleiste ausblenden'
  const inspectorToggle = (
    <button
      type="button"
      className="icon inspectorToggle"
      aria-label={toggleLabel}
      title={toggleLabel}
      aria-expanded={!inspectorClosed}
      aria-controls="mail-inspector"
      onClick={() => {
        setInspectorClosed(!inspectorClosed)
        try {
          localStorage.setItem(inspectorKey, String(!inspectorClosed))
        } catch {
          // The view still works when local storage is unavailable.
        }
      }}
    >
      {inspectorClosed ? <PanelRightOpen /> : <PanelRightClose />}
    </button>
  )
  const [tab, setTab] = useState(0),
    [reverse, sort] = useState(false),
    [filter, setFilter] = useState(-1)
  const config = useServer((s) => s.config)
  const [rulesOpen, editRules] = useState(false)
  const [ruleMail, chooseSender] = useState<Thread['messages'][number]>()
  const [folderEdit, editFolder] = useState<FolderEdit>()
  const [joining, connect] = useState<Thread>()
  const [actions, menu] = useState<RowActions>()
  function contextMenu(
    e: React.MouseEvent,
    action: Omit<RowActions, 'x' | 'y'>,
  ) {
    e.preventDefault()
    const box = e.currentTarget.getBoundingClientRect()
    menu({
      ...action,
      x: e.clientX || box.left + 20,
      y: e.clientY || box.top + 25,
    })
  }
  const [initialPage] = useState(() =>
    folder === 0 && count && inboxPage.current?.version === config?.version
      ? inboxPage.current?.rows
      : undefined,
  )
  const [ready, setReady] = useState(!live || !count || !!initialPage)
  const [rows, setRows] = useState<Entry[]>(initialPage ?? []),
    [loadError, fail] = useState(false),
    [limit, more] = useState(100),
    [hasMore, setMore] = useState(initialPage?.length === 100 && count > 100),
    [category, choose] = useState(''),
    [period, range] = useState('')
  const [query, search] = useState<string | null>(null)
  const term = query?.trim() || ''
  const [matches, setMatches] = useState<{
    term: string
    folder: number
    hits: Map<number, number>
  }>()
  // Keep the last list and reader stable until the next search finishes.
  const hits = matches?.folder === folder ? matches.hits : undefined
  const appliedTerm =
    live && folder !== 1 ? (hits ? matches?.term || '' : '') : term
  const searching = live && folder !== 1 && term !== appliedTerm && !loadError
  const rowsRef = useRef<HTMLDivElement>(null)
  const queryRef = useRef<HTMLInputElement>(null)
  const localMatch = (...fields: string[]) => {
    const text = fields.join(' ').toLowerCase()
    return appliedTerm
      .toLowerCase()
      .split(/\s+/)
      .every((word) => text.includes(word))
  }
  useEffect(() => {
    search(null)
    setMatches(undefined)
  }, [folder])
  useEffect(() => {
    if (rowsRef.current) rowsRef.current.scrollTop = 0
  }, [term, folder, tab, category, period])
  const initialId = useRef(id).current
  const selectedId =
    initialId < 0 &&
    Number.isSafeInteger(-initialId) &&
    initialId !== Number.MIN_SAFE_INTEGER
      ? -initialId
      : 0
  useEffect(() => {
    more(100)
  }, [category, period, tab, folder, reverse, term])
  useEffect(() => {
    if (!live) return
    if (folder === 1 || (!term && config?.count === 0)) {
      setMatches(undefined)
      setMore(false)
      setRows([])
      setReady(true)
      return
    }
    let current = true
    async function readPages() {
      const data: Entry[] = []
      let page: Entry[] = []
      let found: [number, number][] = []
      for (let offset = 0; offset < limit && current; offset += 100) {
        const result = await api(
          (term ? 'review/filter?' : 'review?') +
            new URLSearchParams({
              category,
              folder: String(folder),
              period,
              tab: String(tab),
              asc: reverse ? '1' : '0',
              offset: String(offset),
            }),
          term ? { term } : undefined,
        )
        if (term) found = result.hits
        page = term ? result.rows : result
        data.push(...page)
        if (page.length < 100) break
      }
      const extra =
        selectedId &&
        !term &&
        !data.some((r) => r.id === selectedId) &&
        !category &&
        !period &&
        !tab
          ? await api('review?one=' + selectedId)
          : []
      if (current) {
        setMatches(term ? { term, folder, hits: new Map(found) } : undefined)
        if (
          !folder &&
          !term &&
          !category &&
          !period &&
          !tab &&
          !reverse &&
          config
        ) {
          inboxPage.current = {
            version: config.version,
            rows: data.slice(0, 100),
          }
        }
        setReady(true)
        setRows([...data, ...extra])
        setMore(page.length === 100 && data.length < count)
        fail(false)
      }
    }
    const timer = window.setTimeout(
      () =>
        readPages().catch(() => {
          if (current) fail(true)
        }),
      term ? 160 : 0,
    )
    return () => {
      clearTimeout(timer)
      current = false
    }
  }, [
    term,
    config?.version,
    count,
    limit,
    category,
    period,
    tab,
    reverse,
    selectedId,
    folder,
  ])
  async function flags(
    row: Entry,
    updates: { unread?: boolean; starred?: boolean },
    action = 'flags',
  ) {
    try {
      await api('review', { id: row.id, action, ...updates })
      setRows((rs) =>
        action === 'flags'
          ? rs.map((x) => (x.id === row.id ? { ...x, ...updates } : x))
          : rs.filter((x) => x.id !== row.id),
      )
      await refresh()
    } catch {
      a.toast('Änderung konnte nicht gespeichert werden.')
    }
  }
  const queued = rows.map((row) => {
    const time = new Date(row.message.received || row.received_at)
    return {
      id: -row.id,
      receivedId: row.id,
      receivedAt: row.received_at,
      category: row.analysis.type,
      star: row.starred,
      unread: row.unread,
      folder: 0,
      status: 0,
      name: row.analysis.band || row.message.sender,
      subject: row.message.subject,
      time: time.toLocaleDateString('de-DE', {
        day: '2-digit',
        month: '2-digit',
      }),
      row,
    }
  })
  const older = (x: (typeof queued)[number] | Band) =>
    'row' in x
      ? !!x.row.historical
      : !!x.receivedAt &&
        Date.parse(x.receivedAt) < Date.now() - 30 * 86400000 &&
        !x.dates.some((d) => d >= new Date().toISOString().slice(0, 10))
  const catalog = useLetters()
  const unread = useUnread()
  type Item = (typeof queued)[number] | Band
  const [reading, keep] = useState<Item>()
  useEffect(
    () => keep(undefined),
    [tab, folder, category, period, term, filter],
  )
  async function setUnread(x: Item, value: boolean) {
    if (!live || !x.receivedId) return patch(x.id, { unread: value })
    const t = catalog.inbox.get(x.receivedId)
    const viewed = new Set<number>([x.receivedId])
    for (const m of t?.messages || []) if (m.inbound) viewed.add(m.inbound)
    try {
      await api('review', {
        action: 'threadRead',
        id: x.receivedId,
        viewed: [...viewed],
        unread: value,
      })
      setRows((rows) =>
        rows.map((r) => (viewed.has(r.id) ? { ...r, unread: value } : r)),
      )
      // A pending workspace save can defer refresh. Keep the list and
      // badge in sync with the just-saved server flags in the meantime.
      useServer.setState((s) => {
        if (!s.config?.unreadIds) return {}
        const ids = new Set(s.config.unreadIds)
        for (const n of viewed) value ? ids.add(n) : ids.delete(n)
        return { config: { ...s.config, unreadIds: [...ids] } }
      })
      for (const b of useDB.getState().artists) {
        if (b.receivedId && viewed.has(b.receivedId) && b.unread !== value)
          patch(b.id, { unread: value })
      }
      await refresh()
    } catch {
      a.toast('Lesestatus konnte nicht gespeichert werden.')
    }
  }
  const trashFolder = live && folder === 4
  const sentFolder = live && (folder === 2 || trashFolder)
  async function trash(id: number, restore = false) {
    try {
      await api('letters/trash', { id, restore })
      await Promise.all([loadLetters(), refresh()])
      a.toast(
        restore
          ? 'Nachricht wiederhergestellt'
          : 'Eine Nachricht im Bucko-Papierkorb · Original bleibt im Postfach',
      )
    } catch {
      a.toast('Verschieben fehlgeschlagen. Bitte erneut versuchen.')
    }
  }
  const [choosing, pickTrash] = useState<Thread>()
  const [discard, askDiscard] = useState<Draft>()
  function openDraftAction(items?: Draft[]) {
    // saveDraft keeps the last edited draft first. All others stay available in the reader.
    const draft = items?.[0]
    if (!draft) return null
    const label =
      items.length > 1
        ? 'Zuletzt bearbeiteten Entwurf öffnen'
        : 'Entwurf direkt öffnen'
    return (
      <button
        type="button"
        className="icon rowTool rowDraft"
        title={label}
        aria-label={label}
        onClick={() => edit(draft)}
      >
        <SquarePen />
      </button>
    )
  }
  function rowAction(id?: number, t?: Thread) {
    if (!id) return null
    const title = trashFolder
      ? 'Nachricht wiederherstellen'
      : 'Diese Nachricht in den Bucko-Papierkorb verschieben'
    return (
      <button
        type="button"
        className="icon rowTool trashRow"
        title={title}
        aria-label={title}
        onClick={() =>
          t && t.messages.length > 1 ? pickTrash(t) : trash(id, trashFolder)
        }
      >
        {trashFolder ? <Undo2 /> : <Trash2 />}
      </button>
    )
  }
  const sent = (trashFolder ? catalog.trash : catalog.threads)
    .flatMap((t) => {
      const latest = appliedTerm
        ? t.messages.find((m) => m.id === hits?.get(t.id))
        : t.messages.filter((m) => trashFolder || m.sent).at(-1)
      return latest ? [{ thread: t, latest }] : []
    })
    .sort((a, b) => b.latest.stamp.localeCompare(a.latest.stamp))
  const outgoing = sent.find((x) => x.thread.id === sentId) ?? sent[0]
  const threadOf = (x: (typeof queued)[number] | Band) =>
    catalog.inbox.get(x.receivedId || 0)
  // Match any message in this conversation, including replies to an older
  // message. A shared recipient alone doesn't identify the right thread.
  const draftIndex = new Map<string, Draft[]>()
  function draftKey(inbound?: number, band?: number) {
    const t = inbound && catalog.inbox.get(inbound)
    return t ? 'thread:' + t.id : inbound ? 'mail:' + inbound : 'band:' + band
  }
  for (const d of drafts) {
    if (d.sent) continue
    const inbound = d.replyTo ?? d.forwardOf ?? artists[d.band]?.receivedId
    if (!inbound && d.band < 0) continue
    const key = draftKey(inbound, d.band)
    const group = draftIndex.get(key)
    if (group) group.push(d)
    else draftIndex.set(key, [d])
  }
  const forMail = (x: Item) => draftIndex.get(draftKey(x.receivedId, x.id))
  const forThread = (t: Thread) => draftIndex.get('thread:' + t.id)
  const matchesSearch = (t?: Thread, b?: Band) =>
    !appliedTerm ||
    hits?.has(t?.id ?? -1) ||
    (b &&
      localMatch(
        b.name,
        b.email,
        b.city,
        b.subject,
        b.body,
        b.sender,
        ...b.bandTags,
        ...b.mailTags,
      ))
  const loadingInbox =
    live && !folder && !loadError && (!ready || !catalog.loaded)
  const candidates = (loadingInbox ? [] : [...artists, ...queued]).filter(
    (x) =>
      (threadOf(x)?.folder ?? x.folder) === folder &&
      matchesSearch(threadOf(x), 'row' in x ? undefined : x) &&
      !catalog.deleted.has(x.receivedId || 0) &&
      (!category || (threadOf(x)?.tag ?? x.category) === category) &&
      (!period || older(x) === (period === 'older')) &&
      (!tab || (tab === 1 ? unread.has(x) : x.star)) &&
      (filter < 0 || filter === x.status),
  )
  if (live)
    candidates.sort(
      (a, b) =>
        Number(older(a)) - Number(older(b)) ||
        (reverse ? -1 : 1) *
          ((Date.parse(b.receivedAt || '') || 0) -
            (Date.parse(a.receivedAt || '') || 0) ||
            (b.receivedId || 0) - (a.receivedId || 0)),
    )
  else if (reverse) candidates.reverse()
  const seen = new Set<number>()
  const focused = candidates.find((x) => x.id === id)
  const items = candidates.filter((x) => {
    const t = threadOf(x)
    if (!t) return true
    if (focused && t === threadOf(focused)) return x === focused
    if (seen.has(t.id)) return false
    seen.add(t.id)
    return true
  })
  const stamp = (x: (typeof candidates)[number]) =>
    threadOf(x)?.messages.at(-1)?.stamp ?? x.receivedAt
  if (live)
    items.sort(
      (a, b) =>
        Number(older(a)) - Number(older(b)) ||
        (reverse ? -1 : 1) *
          ((Date.parse(stamp(b) || '') || 0) -
            (Date.parse(stamp(a) || '') || 0)),
    )
  // Removing the last unread row must not close the message being read.
  const retained =
    tab === 1 &&
    reading &&
    reading.id === id &&
    (threadOf(reading)?.folder ?? reading.folder) === folder &&
    !catalog.deleted.has(reading.receivedId || 0)
      ? reading
      : undefined
  const selected = items.find((x) => x.id === id) ?? retained ?? items[0]
  id = selected?.id ?? 0
  const b = artists[id]
  const entry = selected && 'row' in selected ? selected.row : undefined
  useEffect(() => {
    useServer.setState({ incoming: entry })
    return () => useServer.setState({ incoming: undefined })
  }, [entry])
  const index = items.indexOf(selected)
  const read = (x: Item) => {
    if (tab === 1) keep(x)
    if (unread.has(x)) void setUnread(x, false)
    if ('row' in x) incoming(x.id)
    else a.select(x.id)
  }
  function rowMenu(e: React.MouseEvent, x: (typeof items)[number]) {
    if (!live) return
    contextMenu(e, {
      current: folder,
      inbound: x.receivedId,
      unread: unread.has(x),
      star: x.star,
      open: () => read(x),
      read: () => void setUnread(x, !unread.has(x)),
      mark: () => {
        'row' in x
          ? void flags(x.row, { starred: !x.star })
          : patch(x.id, { star: !x.star })
      },
    })
  }
  // Mail rows can appear before the full conversation index is loaded.
  const contextThread = catalog.inbox.get(actions?.inbound || 0)
  const contextMessage = contextThread?.messages.find(
    (m) => m.inbound === actions?.inbound,
  )
  const contextId = contextMessage?.id
  const resolved: RowActions | undefined =
    actions && contextThread && contextId
      ? {
          ...actions,
          senderRule: contextMessage.email && !contextMessage.sent
            ? () => chooseSender(contextMessage)
            : undefined,
          connect: () => connect(contextThread),
          linked: !!contextThread.connections?.length,
          move: contextThread.owner
            ? (n) => void organize(contextThread, { folder: n }, a.toast)
            : undefined,
          remove: () =>
            contextThread.messages.length > 1
              ? pickTrash(contextThread)
              : void trash(contextId),
        }
      : actions
  const move = (f: number) => {
    const thread = b && threadOf(b)
    if (thread?.owner && [0, 3].includes(f)) {
      void organize(thread, { folder: f }, a.toast)
      return
    }
    patch(id, { folder: f })
    const next = items[index + 1] ?? items[index - 1]
    if (next) read(next)
    else back()
    a.toast('Verschoben in „' + folderLabel(f) + '“')
  }
  const mail = folder === 1 || sentFolder || folder === 2
  const active = !mail && selected && b ? id : undefined
  useEffect(() => context(active), [active, context])
  const letters = drafts.filter((d) => {
    if (d.sent !== (folder === 2)) return false
    if (!term) return true
    const addresses = new Set(
      [d.to, d.cc, d.bcc]
        .join(',')
        .toLowerCase()
        .split(',')
        .map((s) => s.trim()),
    )
    const bands = artists.filter(
      (b) => !b.deleted && b.email && addresses.has(b.email.toLowerCase()),
    )
    return localMatch(
      d.to,
      d.cc,
      d.bcc,
      d.subject,
      d.body,
      ...bands.map((b) => b.name),
    )
  })
  const match =
    appliedTerm && selected
      ? hits?.get(threadOf(selected)?.id ?? -1)
      : undefined
  const resetLabel = live ? 'Alle Filter entfernen' : 'Alle Status'
  // Only evaluated for an open menu. Each bucket counts a conversation once,
  // even when different messages in it match different filters.
  function menuCounts() {
    const folders = new Map<number, MailCount>()
    const filters = new Map<string, MailCount>()
    for (const label of [
      resetLabel,
      ...Object.values(categories),
      'Aktuell',
      'Früher',
      ...states,
    ])
      filters.set(label, { unread: 0, total: 0 })
    const seen = new Map<MailCount, Set<string>>()
    function add(count: MailCount, key: string, isUnread: boolean) {
      const ids = seen.get(count) ?? new Set<string>()
      if (ids.has(key)) return
      ids.add(key)
      seen.set(count, ids)
      count.total++
      if (isUnread) count.unread++
    }
    function include(
      receivedId: number | undefined,
      historical: boolean,
      star: boolean,
      category?: string | null,
      b?: Band,
    ) {
      if (receivedId && catalog.deleted.has(receivedId)) return
      const t = catalog.inbox.get(receivedId || 0)
      const location = t?.folder ?? b?.folder ?? 0
      if (location < 0) return
      const key = t ? 't' + t.id : receivedId ? 'r' + receivedId : 'b' + b?.id
      const isUnread = unread.has({ receivedId, unread: b?.unread ?? false })
      const count = folders.get(location) ?? { unread: 0, total: 0 }
      folders.set(location, count)
      add(count, key, isUnread)
      if (location !== folder || (tab === 2 && !star) || !matchesSearch(t, b))
        return
      for (const label of [
        resetLabel,
        states[b?.status ?? 0],
        historical ? 'Früher' : 'Aktuell',
        categories[t?.tag ?? category ?? ''],
      ]) {
        const bucket = filters.get(label)
        if (bucket) add(bucket, key, isUnread)
      }
    }
    for (const b of artists)
      include(b.receivedId, older(b), b.star, b.category, b)
    for (const [id, historical, star, type] of config?.mailIndex ?? [])
      include(id, historical, star, type)
    folders.set(1, { unread: 0, total: drafts.filter((d) => !d.sent).length })
    folders.set(2, {
      unread: 0,
      total: live
        ? catalog.threads.filter((t) => t.messages.some((m) => m.sent)).length
        : drafts.filter((d) => d.sent).length,
    })
    if (live) folders.set(4, { unread: 0, total: catalog.trash.length })
    return { folders, filters }
  }
  const pick = (f: number) => {
    change(f)
    setTab(0)
    choose('')
    range('')
    setFilter(-1)
    back()
  }
  return (
    <div
      className={
        'inbox ' +
        (inspectorClosed ? 'inspectorClosed ' : '') +
        (open && (sentFolder ? sent.length : selected) ? 'reading' : '')
      }
    >
      {discard && (
        <DiscardDraft
          draft={discard}
          cancel={() => askDiscard(undefined)}
          done={() => {
            askDiscard(undefined)
            a.toast('Entwurf verworfen')
          }}
        />
      )}
      <Dialog
        className="dialog"
        open={!!choosing}
        onClose={() => pickTrash(undefined)}
        fullWidth
        maxWidth="sm"
      >
        {choosing && (
          <div className="form">
            <h2>Welche Mail löschen?</h2>
            <p>
              Nur die gewählte Nachricht wandert in den Bucko-Papierkorb. Das
              Original bleibt im Postfach.
            </p>
            {[...choosing.messages].reverse().map((m) => (
              <div className="trashChoice flex" key={m.id}>
                <span className="grow">
                  <strong>{m.sent ? 'Du' : m.sender}</strong> ·{' '}
                  {new Date(m.stamp).toLocaleString('de-DE', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                  <small>{m.subject}</small>
                </span>
                <SourceMail thread={choosing} source={m.id} />
                <Icon
                  label="Diese Mail löschen"
                  run={() => {
                    pickTrash(undefined)
                    void trash(m.id)
                  }}
                >
                  <Trash2 />
                </Icon>
              </div>
            ))}
            <button
              className="btn"
              type="button"
              onClick={() => pickTrash(undefined)}
            >
              Abbrechen
            </button>
          </div>
        )}
      </Dialog>
      <aside className="list">
        <div className="listtitle flex between">
          <FolderMenu
            counts={() => menuCounts().folders}
            folder={folder}
            pick={pick}
            edit={editFolder}
            rules={() => editRules(true)}
            review={() => review()}
            notify={a.toast}
          />
          <div className="flex bookTools">
            <Icon
              label="Ordner durchsuchen"
              active={query !== null}
              run={() => {
                search(query === null ? '' : null)
                back()
              }}
            >
              <Search />
            </Icon>
            {live && (
              <ContactBook
                write={(email) => edit({ ...emptyDraft(), to: email })}
              />
            )}
            <Icon label="Neue Nachricht" run={() => a.compose('new', id)}>
              <SquarePen />
            </Icon>
          </div>
        </div>
        {query !== null && (
          <div className="folderSearch flex">
            <Search />
            <input
              ref={queryRef}
              autoFocus
              aria-label="In diesem Ordner suchen"
              maxLength={160}
              placeholder={folderLabel(folder) + ' durchsuchen …'}
              value={query}
              onChange={(e) => {
                search(e.target.value)
                fail(false)
                back()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  search(null)
                }
              }}
            />
            {searching && (
              <small role="status" aria-label="Suche läuft">
                …
              </small>
            )}
            {term && !searching && !loadError && (
              <small aria-live="polite">
                {(sentFolder ? sent : mail ? letters : items).length}
                {!mail && hasMore ? '+' : ''}
              </small>
            )}
            <Icon
              label={query ? 'Suchtext löschen' : 'Ordnersuche schließen'}
              run={() => {
                search(query ? '' : null)
                queryRef.current?.focus()
              }}
            >
              <X />
            </Icon>
          </div>
        )}
        {joining && (
          <ThreadLink
            thread={joining}
            close={() => connect(undefined)}
            done={() => a.toast('Verläufe aktualisiert')}
          />
        )}
        {resolved && (
          <RowMenu
            actions={resolved}
            close={() => menu(undefined)}
            edit={editFolder}
          />
        )}
        {folderEdit && (
          <FolderEditor
            edit={folderEdit}
            close={() => {
              editFolder(undefined)
              if (
                folder >= 6 &&
                !useLetters.getState().folders.some((f) => f.id === folder)
              )
                pick(0)
            }}
          />
        )}
        {rulesOpen && <MailRules close={() => editRules(false)} />}
        {ruleMail && (
          <SenderRule email={ruleMail.email} sample={ruleMail} close={() => chooseSender(undefined)} />
        )}
        {!mail && (
          <div className="tabs flex">
            {['Alle', 'Ungelesen', 'Markiert'].map((t, i) => (
              <button
                key={t}
                className={tab === i ? 'on' : ''}
                onClick={() => {
                  setTab(i)
                  const first = artists.find(
                    (x) =>
                      x.folder === folder &&
                      (!i || (i === 1 ? x.unread : x.star)) &&
                      (filter < 0 || filter === x.status),
                  )
                  if (first && !live) a.select(first.id)
                  back()
                }}
              >
                {t}
              </button>
            ))}
            <Menu
              title={
                <SlidersHorizontal
                  className={
                    filter >= 0 || reverse || category || period ? 'orange' : ''
                  }
                />
              }
              label="Filtern und sortieren"
              counts={() => menuCounts().filters}
              items={[
                [
                  reverse ? 'Neueste zuerst' : 'Älteste zuerst',
                  () => sort(!reverse),
                ],
                [
                  resetLabel,
                  () => {
                    setFilter(-1)
                    choose('')
                    range('')
                  },
                  filter === -1 && !category && !period,
                ],
                ...(live && !mail
                  ? Object.entries({
                      ...categories,
                      current: 'Aktuell',
                      older: 'Früher',
                    }).map(([k, label]): [string, () => void, boolean] => [
                      label,
                      () => {
                        setFilter(-1)
                        choose(k in categories ? k : '')
                        range(k in categories ? '' : k)
                        back()
                      },
                      k === category || k === period,
                    ])
                  : []),
                ...states.map((s, i): [string, () => void, boolean] => [
                  s,
                  () => {
                    setFilter(i)
                    choose('')
                    range('')
                    const first =
                      items.find((x) => x.status === i) ??
                      artists.find((x) => x.folder === folder && x.status === i)
                    if (first && !live) read(first)
                    back()
                  },
                  filter === i,
                ]),
              ]}
            />
          </div>
        )}
        {(category || period) && (
          <button
            className="activeType"
            onClick={() => {
              choose('')
              range('')
            }}
          >
            {categories[category] ||
              (period === 'older' ? 'Früher' : 'Aktuell')}{' '}
            ×
          </button>
        )}
        <div
          className="rows"
          aria-busy={searching || loadingInbox}
          ref={rowsRef}
          onScroll={(e) => {
            const el = e.currentTarget
            if (
              !mail &&
              hasMore &&
              el.scrollHeight - el.scrollTop - el.clientHeight < 240
            ) {
              setMore(false)
              more(limit + 100)
            }
          }}
        >
          {sentFolder
            ? sent.map(({ thread: t, latest: m }) => (
                <div
                  className="mailRow"
                  key={t.id}
                  onContextMenu={(e) =>
                    contextMenu(e, {
                      current: t.folder ?? folder,
                      connect: trashFolder ? undefined : () => connect(t),
                      linked: !!t.connections?.length,
                      open: () => {
                        incoming(0, t.id)
                      },
                      move:
                        !trashFolder && t.owner
                          ? (n) => void organize(t, { folder: n }, a.toast)
                          : undefined,
                      restore: trashFolder
                        ? () => void trash(m.id, true)
                        : undefined,
                      remove: trashFolder
                        ? undefined
                        : () =>
                            t.messages.length > 1
                              ? pickTrash(t)
                              : void trash(m.id),
                    })
                  }
                >
                  <button
                    className={
                      'row ' + (outgoing.thread.id === t.id ? 'current' : '')
                    }
                    key={t.id}
                    onClick={() => {
                      incoming(0, t.id)
                    }}
                  >
                    <Mail />
                    <div className="summary">
                      <div className="flex">
                        <strong>
                          {m.sent
                            ? m.recipientName || m.to || 'Gesendet'
                            : m.sender}
                        </strong>
                        {!trashFolder && <DraftMarker items={forThread(t)} />}
                        <small>
                          {new Date(m.stamp).toLocaleDateString('de-DE', {
                            day: '2-digit',
                            month: '2-digit',
                          })}
                        </small>
                      </div>
                      <MailCc message={m} thread={t} own={config?.user} />
                      <p>{m.subject}</p>
                      <MailPreview text={m.preview ?? ''} />
                      <div className="flex between">
                        <span className="kindBadge">
                          {trashFolder
                            ? m.sent
                              ? 'Gesendet'
                              : 'Eingang'
                            : statusOf(t) || 'Gesendet'}
                        </span>
                        <MailDate thread={t} />
                        <small>{t.messages.length} im Verlauf</small>
                      </div>
                    </div>
                  </button>
                  {!trashFolder && openDraftAction(forThread(t))}
                  {rowAction(m.id, t)}
                </div>
              ))
            : mail
              ? letters.map((d) => (
                  <div className="mailRow draftRow" key={d.id}>
                    <button className="row" onClick={() => edit(d)}>
                      <Mail />
                      <div className="summary">
                        <strong>{d.to || 'Kein Empfänger'}</strong>
                        <p>{d.subject || 'Ohne Betreff'}</p>
                        <small>{d.body.slice(0, 35)}</small>
                      </div>
                    </button>
                    {!d.sent && (
                      <button
                        className="icon rowTool trashRow"
                        type="button"
                        aria-label="Entwurf verwerfen"
                        title="Entwurf verwerfen"
                        onClick={() => askDiscard(d)}
                      >
                        <Trash2 />
                      </button>
                    )}
                  </div>
                ))
              : items.map((x) => {
                  const t = threadOf(x),
                    m = t?.messages.find((m) => m.inbound === x.receivedId),
                    latest =
                      t?.messages.find((m) => m.id === hits?.get(t.id)) ||
                      t?.messages.at(-1),
                    tags = t ? uniqueTags(t.messages) : []
                  return (
                    <div
                      className="mailRow"
                      key={x.id}
                      onContextMenu={(e) => rowMenu(e, x)}
                    >
                      <button
                        className={
                          'row ' +
                          (older(x) ? 'older ' : '') +
                          (id === x.id ? 'current' : '')
                        }
                        key={x.id}
                        onClick={() => read(x)}
                      >
                        <div className="thumb">
                          {'row' in x && m?.photo != null ? (
                            <img
                              className="photo bandPhoto"
                              loading="lazy"
                              alt=""
                              src={fileURL(m.id, m.photo, true)}
                            />
                          ) : 'row' in x ? (
                            <span className="avatar">
                              {x.name.slice(0, 2).toUpperCase()}
                            </span>
                          ) : (
                            <Photo id={x.id} />
                          )}
                        </div>
                        <div className="summary">
                          <div className="flex">
                            <strong>{x.name}</strong>
                            <DraftMarker items={forMail(x)} />
                            {t && t.messages.length > 1 && (
                              <span className="threadBadge">
                                {t.messages.length}
                              </span>
                            )}
                            {t?.messages.some((m) => m.files.length > 0) && (
                              <Paperclip aria-label="Anhänge" />
                            )}
                            {x.star && (
                              <Star className="orange" fill="currentColor" />
                            )}
                            <small>
                              {older(x) ? 'Früher · ' : ''}
                              {latest
                                ? new Date(latest.stamp).toLocaleDateString(
                                    'de-DE',
                                    { day: '2-digit', month: '2-digit' },
                                  )
                                : x.time}
                            </small>
                          </div>
                          {t && latest && (
                            <MailCc
                              message={latest}
                              thread={t}
                              own={config?.user}
                              primary={m?.email}
                            />
                          )}
                          <p>
                            {latest?.sent ? 'Du · ' : ''}
                            {latest?.subject || x.subject}
                          </p>
                          <MailPreview
                            text={
                              latest?.preview ??
                              localPreview(
                                'row' in x ? x.row.message.body : x.body,
                              )
                            }
                          />
                          <div className="flex between">
                            {x.category ? (
                              <span
                                className="kindBadge"
                                data-kind={t?.tag || x.category}
                              >
                                {'row' in x && x.row.queued
                                  ? 'Analyse läuft …'
                                  : tagName(t, x.category)}
                              </span>
                            ) : (
                              <Tag value={x.status} />
                            )}
                            <MailDate thread={t} />
                            {tags.length > 0 && (
                              <span
                                className="threadRuleTag"
                                title={tags.map((h) => h.tag).join(', ')}
                              >
                                {tags[0].tag}
                              </span>
                            )}
                            {unread.has(x) && <i className="unread" />}
                          </div>
                        </div>
                      </button>
                      {openDraftAction(forMail(x))}
                      {rowAction(m?.id, t)}
                    </div>
                  )
                })}
          {!mail && !searching && hasMore && (
            <button className="btn full" onClick={() => more(limit + 100)}>
              Weitere Nachrichten
            </button>
          )}
          {loadError && (
            <p role="alert">Nachrichten konnten nicht geladen werden.</p>
          )}
          {!loadError &&
            !(sentFolder ? sent : mail ? letters : items).length && (
              <div className="empty">
                {loadingInbox
                  ? 'Posteingang wird geladen …'
                  : searching
                    ? 'Suche …'
                    : term
                      ? 'Keine Treffer in diesem Ordner'
                      : 'Keine Nachrichten'}
              </div>
            )}
        </div>
      </aside>
      {sentFolder && outgoing ? (
        <main className="reader sentReader">
          <div className="toolbar flex">
            <button className="icon mobile" aria-label="Zurück" onClick={back}>
              <ArrowLeft />
            </button>
            {trashFolder ? (
              <>
                <Trash2 /> Papierkorb
                <span className="grow" />
                <button
                  className="btn"
                  onClick={() => trash(outgoing.latest.id, true)}
                >
                  <Undo2 /> Wiederherstellen
                </button>
              </>
            ) : (
              <>
                <Mail /> Gesendet <span className="grow" />
                <DraftLinks items={forThread(outgoing.thread)} edit={edit} />
                <BandCheck thread={outgoing.thread} />
              </>
            )}
          </div>
          <div className="letterScroll" key={outgoing.thread.id}>
            <div className="letter enter">
              <Conversation
                thread={outgoing.thread}
                match={appliedTerm ? outgoing.latest.id : undefined}
                focus={outgoing.latest.id}
              />
            </div>
          </div>
        </main>
      ) : mail || !selected ? (
        <div className="empty wide">
          {loadingInbox ? null : term ? (
            searching ? (
              'Suche …'
            ) : (
              'Keine passenden Nachrichten'
            )
          ) : live && count > 0 && !mail ? (
            tab || filter >= 0 || category || period || folder !== 0 ? (
              'Keine passenden Nachrichten'
            ) : loadError ? (
              'Abruf fehlgeschlagen'
            ) : rows.length || catalog.threads.length ? (
              'Keine Nachrichten in dieser Ansicht'
            ) : (
              'Nachrichten werden geladen …'
            )
          ) : live && !artists.length && !mail && folder === 0 ? (
            <div className="onboard">
              <h1>Die erste Anfrage</h1>
              <p>
                Verbinde dein IMAP-Postfach oder importiere eine EML-Datei.
                Deine Mails bleiben im Original unverändert.
              </p>
              <button className="btn primary" onClick={() => review()}>
                Mail-Sichtung öffnen
              </button>
            </div>
          ) : mail && letters.length ? (
            'Nachricht auswählen'
          ) : (
            'Keine Nachrichten in dieser Ansicht'
          )}
        </div>
      ) : entry ? (
        <Incoming
          inspectorToggle={inspectorToggle}
          match={match}
          key={entry.id + '-' + match}
          entry={entry}
          back={back}
          review={() => review(entry)}
          unread={unread.has(selected)}
          toggleRead={() => void setUnread(selected, !unread.has(selected))}
          flags={flags}
          notify={a.toast}
          folder={folder}
          draftLinks={<DraftLinks items={forMail(selected)} edit={edit} />}
          reply={() => edit(replyDraft(entry.message, entry.id))}
          forward={() => edit(forwardDraft(entry.message, -1, entry.id))}
          prev={index > 0 ? () => read(items[index - 1]) : undefined}
          next={
            index < items.length - 1 ? () => read(items[index + 1]) : undefined
          }
        />
      ) : (
        <>
          <main className="reader">
            <div className="toolbar flex">
              <button
                className="icon mobile"
                aria-label="Zurück"
                onClick={back}
              >
                <ArrowLeft />
              </button>
              {live && (
                <MailTag
                  thread={threadOf(b)}
                  fallback={b.category}
                  notify={a.toast}
                />
              )}
              <Genres key={id} b={b} mail />
              <BandCheck compact thread={threadOf(b)} />
              <span className="grow" />
              <DraftLinks items={forMail(selected)} edit={edit} />
              <div className="mailTools flex">
                <Icon
                  label={b.star ? 'Markierung entfernen' : 'Markieren'}
                  run={() => patch(id, { star: !b.star })}
                >
                  <Star
                    className={b.star ? 'orange' : ''}
                    fill={b.star ? 'currentColor' : 'none'}
                  />
                </Icon>
                <Icon
                  label={folder ? 'Zurück in den Posteingang' : 'Archivieren'}
                  run={() => move(folder ? 0 : 3)}
                >
                  {folder ? <Undo2 /> : <Archive />}
                </Icon>
                <Icon
                  label={
                    unread.has(b)
                      ? 'Als gelesen markieren'
                      : 'Als ungelesen markieren'
                  }
                  run={() => void setUnread(b, !unread.has(b))}
                >
                  {unread.has(b) ? <MailOpen /> : <Mail />}
                </Icon>
                {folder !== 4 && (
                  <Icon
                    label="In den Papierkorb"
                    run={() => {
                      const m = threadOf(b)?.messages.find(
                        (x) => x.inbound === b.receivedId,
                      )
                      return m ? trash(m.id) : move(4)
                    }}
                  >
                    <Trash2 />
                  </Icon>
                )}
                <Menu
                  label="Weitere Aktionen"
                  title={<Ellipsis />}
                  items={[
                    ['Allen antworten', () => a.compose('reply', b.id)],
                    ['Weiterleiten', () => a.compose('forward', b.id)],
                    ['Bandprofil anzeigen', () => a.profile(id)],
                    ...(!b.deleted
                      ? [
                          [
                            'Termin planen',
                            () => a.plan(undefined, undefined, id),
                          ] as [string, () => void],
                        ]
                      : []),
                  ]}
                />
              </div>
              <button
                className="icon narrow"
                aria-label="Bandprofil"
                onClick={() => a.profile(id)}
              >
                <Users />
              </button>
              <small>
                {index < 0 ? '–' : index + 1} / {items.length}
              </small>
              <button
                className="icon"
                aria-label="Vorherige Nachricht"
                disabled={index <= 0}
                onClick={() => read(items[index - 1])}
              >
                <ChevronLeft />
              </button>
              <button
                className="icon"
                aria-label="Nächste Nachricht"
                disabled={index >= items.length - 1}
                onClick={() => read(items[index + 1])}
              >
                <ChevronRight />
              </button>
              {inspectorToggle}
            </div>
            <div className="letterScroll" key={id}>
              <Letter b={b} a={a} match={match} />
            </div>
          </main>
          <Inspector key={id} b={b} a={a} />
        </>
      )}
    </div>
  )
}

function Incoming({
  inspectorToggle,
  draftLinks,
  unread,
  toggleRead,
  match,
  notify,
  folder,
  entry,
  back,
  review,
  reply,
  forward,
  prev,
  next,
  flags,
}: {
  match?: number
  inspectorToggle: React.ReactNode
  draftLinks: React.ReactNode
  unread: boolean
  toggleRead: () => void
  notify: (s: string) => void
  folder: number
  entry: Entry
  back: () => void
  review: () => void
  reply: () => void
  forward: () => void
  prev?: () => void
  next?: () => void
  flags: (
    row: Entry,
    updates: { unread?: boolean; starred?: boolean },
    action?: string,
  ) => Promise<void>
}) {
  const { message: m, analysis: a } = entry
  const catalog = useLetters()
  const thread = catalog.inbox.get(entry.id)
  const answered = replyTarget(catalog, m.email, entry.id)?.answeredBy
  const { artists, events } = useDB()
  const source = thread?.messages.find((x) => x.inbound === entry.id)
  const known = matchArtist(artists, m.email, a.band)
  const candidates = artists.filter(
    (x) =>
      !x.deleted && x.email && x.email.toLowerCase() === m.email.toLowerCase(),
  )
  const matches = events.filter(
    (e) =>
      e.kind > 0 &&
      (a.dates.includes(e.date) || e.date === thread?.hint?.date) &&
      candidates.some((x) => x.id === e.band) &&
      (!a.band || artists[e.band].name.toLowerCase() === a.band.toLowerCase()),
  )
  const scheduled = thread?.hint && calendarArtist(artists, events, thread.hint)
  const related =
    (scheduled &&
      events.find(
        (e) =>
          e.kind > 0 &&
          e.date === thread?.hint?.date &&
          artists[e.band]?.group === scheduled.group,
      )) ??
    (matches.length === 1 ? matches[0] : undefined)
  const reason = entry.queued
    ? 'KI analysiert …'
    : a.failed
      ? 'KI-Fehler · vorläufig'
      : a.source
  return (
    <>
      <main className="reader">
        <div className="toolbar flex">
          <button className="icon mobile" aria-label="Zurück" onClick={back}>
            <ArrowLeft />
          </button>
          <MailTag thread={thread} fallback={a.type} notify={notify} />
          <BandCheck compact thread={thread} />
          <span className="grow" />
          {draftLinks}
          <div className="mailTools flex">
            <Icon
              label={entry.starred ? 'Markierung entfernen' : 'Markieren'}
              run={() => flags(entry, { starred: !entry.starred })}
            >
              <Star fill={entry.starred ? 'currentColor' : 'none'} />
            </Icon>
            <Icon
              label={folder ? 'Zurück in den Posteingang' : 'Archivieren'}
              run={() =>
                thread?.owner
                  ? organize(thread, { folder: folder ? 0 : 3 }, notify)
                  : flags(entry, {}, 'archived')
              }
            >
              {folder ? <Undo2 /> : <Archive />}
            </Icon>
            <Icon
              label={
                unread ? 'Als gelesen markieren' : 'Als ungelesen markieren'
              }
              run={toggleRead}
            >
              {unread ? <MailOpen /> : <Mail />}
            </Icon>
          </div>
          <button
            className="icon"
            aria-label="Vorherige Nachricht"
            disabled={!prev}
            onClick={prev}
          >
            <ChevronLeft />
          </button>
          <button
            className="icon"
            aria-label="Nächste Nachricht"
            disabled={!next}
            onClick={next}
          >
            <ChevronRight />
          </button>
          {inspectorToggle}
        </div>
        <div className="letterScroll">
          <div className="letter enter inbound">
            <Conversation
              thread={thread}
              actions={
                <ThreadActions
                  answered={answered}
                  reply={reply}
                  forward={forward}
                />
              }
              match={match}
              focus={thread?.messages.find((m) => m.inbound === entry.id)?.id}
              fallback={
                <>
                  <h1>{m.subject}</h1>
                  <div className="flex sender">
                    <span className="avatar">
                      {m.sender.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="senderName">
                      <strong>{m.sender}</strong>
                      <br />
                      <span>{m.email}</span>
                    </div>
                    <span className="when">
                      {new Date(m.received || entry.received_at).toLocaleString(
                        'de-DE',
                        { dateStyle: 'medium', timeStyle: 'short' },
                      )}
                    </span>
                  </div>
                  <p className="mailbody">{m.body}</p>
                </>
              }
            />
            <div className="compactAnalysis">
              <button onClick={review}>
                {reason} · {a.band || 'Zuordnen'} <ChevronRight />
              </button>
            </div>
            <div className="actions flex">
              <button className="btn" onClick={reply}>
                <MessageSquareReply />
                {answered ? 'Weiterschreiben' : 'Antworten'}
              </button>
              <Icon label="Weiterleiten" run={forward}>
                <Forward />
              </Icon>
            </div>
          </div>
        </div>
      </main>
      <aside className="inspector" id="mail-inspector">
        <div className="inside assistantSummary">
          <div className="flex">
            <Sparkles /> {reason}
          </div>
          <h3>{tagName(thread, a.type)}</h3>
          <BandCheck thread={thread} />
          {thread?.manual && (
            <p>Manuell geändert · Ursprünglich {categories[a.type]}</p>
          )}
          {known && <p>Bandprofil · {known.name}</p>}
          {entry.historical && <p>Früher · Nach Datum zurückgestellt</p>}
          {a.band && <b>{a.band}</b>}
          <p>
            {[a.city, ...a.genres, a.support ? 'Support' : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
          {a.type === 'reply' && !thread?.manual && !statusOf(thread) && (
            <p>Antwort oder Rückfrage zu einem laufenden Gespräch.</p>
          )}
          {a.evidence && (
            <>
              <div className="quoteFrom flex">
                <span>
                  {a.source === 'KI' ? 'Mailzitat' : 'Mailauszug'} ·{' '}
                  {source?.sent ? 'Du' : m.sender}
                  <br />
                  {new Date(m.received || entry.received_at).toLocaleString(
                    'de-DE',
                    { dateStyle: 'medium', timeStyle: 'short' },
                  )}
                </span>
                {source && thread && (
                  <SourceMail source={source.id} thread={thread} />
                )}
              </div>
              <blockquote>{a.evidence}</blockquote>
            </>
          )}
          {thread?.verdict?.status === 'open' && (
            <p className="openThread">
              KI zum Verlauf · Keine eindeutige Zusage.
            </p>
          )}
          {[
            ...new Set([
              ...(thread?.hint ? [thread.hint.date] : []),
              ...a.dates,
            ]),
          ].map((date) => (
            <div key={date} className="matchedDate">
              <CalendarDays />
              {pretty(date)}
            </div>
          ))}
          {related ? (
            <p>
              Kalendereintrag · {artists[related.band].name} ·{' '}
              {related.kind === 2 ? 'bereits bestätigt' : 'vorgemerkt'}.
            </p>
          ) : (
            a.type === 'confirmation' && (
              <p>Kein eindeutiger Kalendereintrag zu dieser Zusage.</p>
            )
          )}
          {['confirmation', 'cancellation'].includes(a.type) && (
            <p>Der Kalender bleibt unverändert.</p>
          )}
          <button className="btn full" onClick={review}>
            {a.type === 'booking' ? 'Anfrage zuordnen' : 'Zuordnung öffnen'}
            <ChevronRight />
          </button>
        </div>
      </aside>
    </>
  )
}

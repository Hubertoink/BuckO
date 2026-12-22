import { useState, useEffect, useRef } from 'react'
import { Genres } from './Genres'
import { live } from './mode'
import {
  Archive,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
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
  Plus,
  Reply,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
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
  folders,
  pretty,
  useDB,
  type Draft,
  states,
} from './data'
import { Icon, Rating, Status, Tag, Menu, type Actions } from './shared'
import { Photo, Player } from './Player'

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
  const dates = events
    .filter((s) => s.band === b.id)
    .sort((a, b) => a.date.localeCompare(b.date))
  return (
    <aside className="inspector">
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
        <span className="caption">
          <strong>{b.name}</strong>
          <span>
            <MapPin />
            {b.city}
          </span>
        </span>
      </button>
      {profile && (
        <div className="kit">
          <h3>{live ? 'Kontakt' : 'Electronic Press Kit'}</h3>
          <p>
            {b.name}
            {b.city ? ' aus ' + b.city : ''}
            <br />
            {b.sender} · {b.email}
          </p>
          {!live && <Player band={b} />}
          <div className="flex pair">
            <button className="btn" onClick={() => a.select(b.id)}>
              <Mail />
              Zur Mail
            </button>
            <button
              className="btn primary"
              onClick={() => a.compose('reply', b.id)}
            >
              Antworten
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
        {live && (
          <button
            className="editBand"
            onClick={() => {
              const name = prompt('Bandname', b.name)?.trim()
              if (name)
                patch(b.id, { name, automatic: false }, 'Bandname bearbeitet')
            }}
          >
            Bandname bearbeiten
          </button>
        )}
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

function Letter({ b, a }: { b: Band; a: Actions }) {
  const [detail, toggle] = useState(false)
  return (
    <div className="letter enter">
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
      {!live && <Player band={b} />}
      <div className="actions flex">
        <button className="attachment" onClick={() => a.profile(b.id)}>
          <FileText />{' '}
          {live ? 'Bandprofil' : b.name.replaceAll(' ', '_') + '_EPK'}{' '}
          <ArrowUpRight />
        </button>
        <span className="grow" />
        <Icon label="Antworten" run={() => a.compose('reply', b.id)}>
          <Reply />
        </Icon>
        <Icon label="Weiterleiten" run={() => a.compose('forward', b.id)}>
          <Forward />
        </Icon>
      </div>
    </div>
  )
}

export function Inbox({
  incoming,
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
  context: (id?: number) => void
  incoming: (id: number) => void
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
  const [tab, setTab] = useState(0),
    [reverse, sort] = useState(false),
    [filter, setFilter] = useState(-1)
  const config = useServer((s) => s.config)
  const activity = useServer((s) => s.activity)
  const [rows, setRows] = useState<Entry[]>([]),
    [loadError, fail] = useState(false),
    [limit, more] = useState(100),
    [hasMore, setMore] = useState(false),
    [category, choose] = useState(''),
    [period, range] = useState('')
  const initialId = useRef(id).current
  const selectedId =
    initialId < 0 &&
    Number.isSafeInteger(-initialId) &&
    initialId !== Number.MIN_SAFE_INTEGER
      ? -initialId
      : 0
  useEffect(() => {
    more(100)
  }, [category, period, tab, folder, reverse])
  useEffect(() => {
    if (!live) return
    if (config?.count === 0) {
      setMore(false)
      setRows([])
      return
    }
    let current = true
    async function readPages() {
      const data: Entry[] = []
      let page: Entry[] = []
      for (let offset = 0; offset < limit && current; offset += 100) {
        page = await api(
          'review?' +
            new URLSearchParams({
              category,
              period,
              tab: String(tab),
              asc: reverse ? '1' : '0',
              offset: String(offset),
            }),
        )
        data.push(...page)
        if (page.length < 100) break
      }
      const extra =
        selectedId &&
        !data.some((r) => r.id === selectedId) &&
        !category &&
        !period &&
        !tab
          ? await api('review?one=' + selectedId)
          : []
      if (current) {
        setRows([...data, ...extra])
        setMore(page.length === 100 && data.length < count)
        fail(false)
      }
    }
    readPages().catch(() => {
      if (current) fail(true)
    })
    return () => {
      current = false
    }
  }, [
    config?.version,
    count,
    limit,
    category,
    period,
    tab,
    reverse,
    selectedId,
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
  const items = [...artists, ...queued].filter(
    (x) =>
      x.folder === folder &&
      (!category || x.category === category) &&
      (!period || older(x) === (period === 'older')) &&
      (!tab || (tab === 1 ? x.unread : x.star)) &&
      (filter < 0 || filter === x.status),
  )
  if (live)
    items.sort(
      (a, b) =>
        Number(older(a)) - Number(older(b)) ||
        (reverse ? -1 : 1) *
          ((Date.parse(b.receivedAt || '') || 0) -
            (Date.parse(a.receivedAt || '') || 0) ||
            (b.receivedId || 0) - (a.receivedId || 0)),
    )
  else if (reverse) items.reverse()
  const selected = items.find((x) => x.id === id) ?? items[0]
  id = selected?.id ?? 0
  const b = artists[id]
  const entry = selected && 'row' in selected ? selected.row : undefined
  useEffect(() => {
    useServer.setState({ incoming: entry })
    return () => useServer.setState({ incoming: undefined })
  }, [entry])
  const index = items.indexOf(selected)
  const read = (x: (typeof items)[number]) => {
    if ('row' in x) {
      if (x.unread && tab !== 1) void flags(x.row, { unread: false })
      incoming(x.id)
      return
    }
    if (x.unread && tab !== 1) patch(x.id, { unread: false })
    a.select(x.id)
  }
  const move = (f: number) => {
    patch(id, { folder: f })
    const next = items[index + 1] ?? items[index - 1]
    if (next) read(next)
    else back()
    a.toast('Verschoben in „' + folders[f] + '“')
  }
  const mail = folder === 1 || folder === 2
  const active = !mail && items.length && b ? id : undefined
  useEffect(() => context(active), [active, context])
  const letters = drafts.filter((d) => d.sent === (folder === 2))
  const pick = (f: number) => {
    change(f)
    setTab(0)
    choose('')
    range('')
    setFilter(-1)
    back()
  }
  const assigned = artists.filter((b) => !b.folder && b.category).length
  const total = count + assigned
  const analyzed =
    (config?.classified || 0) +
    artists.filter((b) => !b.folder && b.category && b.source === 'KI').length
  return (
    <div className={'inbox ' + (open && items.length ? 'reading' : '')}>
      <aside className="list">
        <div className="listtitle flex between">
          <Menu
            title={
              <>
                {folders[folder]}
                <ChevronDown />
              </>
            }
            items={folders.map((f, i) => [f, () => pick(i), folder === i])}
          />
          <div className="flex bookTools">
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
        {live && (
          <button onClick={() => review()} className="reviewLink flex between">
            {activity?.busy ? 'Postfach abrufen …' : 'Mail-Sichtung'}
            <strong>
              {config?.scan?.remaining && activity?.busy
                ? config.scan.total -
                  config.scan.remaining +
                  ' / ' +
                  config.scan.total
                : config?.pending
                  ? 'KI analysiert · ' + config.pending
                  : config?.failed
                    ? config.failed + ' KI-Fehler'
                    : total
                      ? analyzed
                        ? 'KI fertig · ' + analyzed
                        : total + ' im Eingang'
                      : 'Import'}{' '}
              <ChevronRight />
            </strong>
          </button>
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
                  if (first) a.select(first.id)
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
              items={[
                [
                  reverse ? 'Neueste zuerst' : 'Älteste zuerst',
                  () => sort(!reverse),
                ],
                [
                  live ? 'Alle Filter entfernen' : 'Alle Status',
                  () => {
                    setFilter(-1)
                    choose('')
                    range('')
                  },
                  filter === -1 && !category && !period,
                ],
                ...(live && folder === 0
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
                    if (first) read(first)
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
          onScroll={(e) => {
            const el = e.currentTarget
            if (
              folder === 0 &&
              hasMore &&
              el.scrollHeight - el.scrollTop - el.clientHeight < 240
            ) {
              setMore(false)
              more(limit + 100)
            }
          }}
        >
          {mail
            ? letters.map((d) => (
                <button className="row" key={d.id} onClick={() => edit(d)}>
                  <Mail />
                  <div className="summary">
                    <strong>{d.to || 'Kein Empfänger'}</strong>
                    <p>{d.subject || 'Ohne Betreff'}</p>
                    <small>{d.body.slice(0, 35)}</small>
                  </div>
                </button>
              ))
            : items.map((x) => (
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
                    {'row' in x ? (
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
                      {x.star && (
                        <Star className="orange" fill="currentColor" />
                      )}
                      <small>
                        {older(x) ? 'Früher · ' : ''}
                        {x.time}
                      </small>
                    </div>
                    <p>{x.subject}</p>
                    <div className="flex between">
                      {x.category ? (
                        <span className="kindBadge" data-kind={x.category}>
                          {'row' in x && x.row.queued
                            ? 'Analyse läuft …'
                            : categories[x.category] || 'Sonstiges'}
                        </span>
                      ) : (
                        <Tag value={x.status} />
                      )}
                      {x.unread && <i className="unread" />}
                    </div>
                  </div>
                </button>
              ))}
          {folder === 0 && hasMore && (
            <button className="btn full" onClick={() => more(limit + 100)}>
              Weitere Nachrichten
            </button>
          )}
          {loadError && (
            <p role="alert">Nachrichten konnten nicht geladen werden.</p>
          )}
          {!(mail ? letters : items).length && (
            <div className="empty">Keine Nachrichten</div>
          )}
        </div>
      </aside>
      {mail || !items.length ? (
        <div className="empty wide">
          {live && count > 0 && !mail ? (
            tab || filter >= 0 || category || period || folder !== 0 ? (
              'Keine passenden Nachrichten'
            ) : loadError ? (
              'Abruf fehlgeschlagen'
            ) : (
              'Nachrichten werden geladen …'
            )
          ) : live && !artists.length && !mail ? (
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
          key={entry.id}
          entry={entry}
          back={back}
          review={() => review(entry)}
          flags={flags}
          reply={() =>
            edit({
              ...emptyDraft(),
              to: entry.message.email,
              subject: 'Re: ' + entry.message.subject.replace(/^Re: /i, ''),
            })
          }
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
              <Genres key={id} b={b} mail />
              <span className="grow" />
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
                    b.unread
                      ? 'Als gelesen markieren'
                      : 'Als ungelesen markieren'
                  }
                  run={() => patch(id, { unread: !b.unread })}
                >
                  {b.unread ? <MailOpen /> : <Mail />}
                </Icon>
                {folder !== 4 && (
                  <Icon label="In den Papierkorb" run={() => move(4)}>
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
                    ['Termin planen', () => a.plan(undefined, undefined, id)],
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
            </div>
            <div className="letterScroll" key={id}>
              <Letter b={b} a={a} />
            </div>
          </main>
          <Inspector key={id} b={b} a={a} />
        </>
      )}
    </div>
  )
}

function Incoming({
  entry,
  back,
  review,
  reply,
  prev,
  next,
  flags,
}: {
  entry: Entry
  back: () => void
  review: () => void
  reply: () => void
  prev?: () => void
  next?: () => void
  flags: (
    row: Entry,
    updates: { unread?: boolean; starred?: boolean },
    action?: string,
  ) => Promise<void>
}) {
  const { message: m, analysis: a } = entry
  const { artists, events } = useDB()
  const candidates = artists.filter(
    (x) => x.email && x.email.toLowerCase() === m.email.toLowerCase(),
  )
  const matches = events.filter(
    (e) =>
      e.kind > 0 &&
      a.dates.includes(e.date) &&
      candidates.some((x) => x.id === e.band) &&
      (!a.band || artists[e.band].name.toLowerCase() === a.band.toLowerCase()),
  )
  const related = matches.length === 1 ? matches[0] : undefined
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
          <span className="kindBadge" data-kind={a.type}>
            {categories[a.type]}
          </span>
          <span className="grow" />
          <div className="mailTools flex">
            <Icon
              label={entry.starred ? 'Markierung entfernen' : 'Markieren'}
              run={() => flags(entry, { starred: !entry.starred })}
            >
              <Star fill={entry.starred ? 'currentColor' : 'none'} />
            </Icon>
            <Icon label="Ablegen" run={() => flags(entry, {}, 'archived')}>
              <Archive />
            </Icon>
            <Icon
              label={
                entry.unread
                  ? 'Als gelesen markieren'
                  : 'Als ungelesen markieren'
              }
              run={() => flags(entry, { unread: !entry.unread })}
            >
              {entry.unread ? <MailOpen /> : <Mail />}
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
        </div>
        <div className="letterScroll">
          <div className="letter enter inbound">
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
            <div className="compactAnalysis">
              <button onClick={review}>
                {reason} · {a.band || 'Zuordnen'} <ChevronRight />
              </button>
            </div>
            <p className="mailbody">{m.body}</p>
            <div className="actions flex">
              <button className="btn" onClick={reply}>
                <Reply />
                Antworten
              </button>
            </div>
          </div>
        </div>
      </main>
      <aside className="inspector">
        <div className="inside assistantSummary">
          <div className="flex">
            <Sparkles /> {reason}
          </div>
          <h3>{categories[a.type]}</h3>
          {entry.historical && <p>Früher · Nach Datum zurückgestellt</p>}
          {a.band && <b>{a.band}</b>}
          <p>
            {[a.city, ...a.genres, a.support ? 'Support' : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
          {a.evidence && <blockquote>{a.evidence}</blockquote>}
          {a.dates.map((date) => (
            <div key={date} className="matchedDate">
              <CalendarDays />
              {pretty(date)}
            </div>
          ))}
          {related ? (
            <p>
              Absender und Datum passen zu {artists[related.band].name} ·{' '}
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

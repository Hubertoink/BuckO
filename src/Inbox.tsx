import { useState, useEffect } from 'react'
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
import { type Band, folders, pretty, useDB, type Draft, states } from './data'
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
  review: () => void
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
  const items = artists.filter(
    (x) =>
      x.folder === folder &&
      (!tab || (tab === 1 ? x.unread : x.star)) &&
      (filter < 0 || filter === x.status),
  )
  if (live ? !reverse : reverse) items.reverse()
  const b = items.find((x) => x.id === id) ?? items[0] ?? artists[id]
  id = b?.id ?? 0
  const index = items.indexOf(b)
  const read = (x: Band) => {
    if (x.unread && tab !== 1) patch(x.id, { unread: false })
    a.select(x.id)
  }
  const move = (f: number) => {
    patch(id, { folder: f })
    const next = items[index + 1] ?? items[index - 1]
    if (next) a.select(next.id)
    else back()
    a.toast('Verschoben in „' + folders[f] + '“')
  }
  const mail = folder === 1 || folder === 2
  const active = !mail && items.length ? id : undefined
  useEffect(() => context(active), [active, context])
  const letters = drafts.filter((d) => d.sent === (folder === 2))
  const pick = (f: number) => {
    change(f)
    setTab(0)
    setFilter(-1)
    back()
  }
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
          <Icon label="Neue Nachricht" run={() => a.compose('new', id)}>
            <SquarePen />
          </Icon>
        </div>
        {live && (
          <button onClick={review} className="reviewLink flex between">
            Mail-Sichtung{' '}
            <strong>
              {count} offen <ChevronRight />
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
                  className={filter >= 0 || reverse ? 'orange' : ''}
                />
              }
              label="Filtern und sortieren"
              items={[
                [
                  reverse ? 'Neueste zuerst' : 'Älteste zuerst',
                  () => sort(!reverse),
                ],
                ['Alle Status', () => setFilter(-1), filter === -1],
                ...states.map((s, i): [string, () => void, boolean] => [
                  s,
                  () => {
                    setFilter(i)
                    const first =
                      items.find((x) => x.status === i) ??
                      artists.find((x) => x.folder === folder && x.status === i)
                    if (first) a.select(first.id)
                    back()
                  },
                  filter === i,
                ]),
              ]}
            />
          </div>
        )}
        <div className="rows">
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
                  className={'row ' + (id === x.id ? 'current' : '')}
                  key={x.id}
                  onClick={() => read(x)}
                >
                  <div className="thumb">
                    <Photo id={x.id} />
                  </div>
                  <div className="summary">
                    <div className="flex">
                      <strong>{x.name}</strong>
                      {x.star && (
                        <Star className="orange" fill="currentColor" />
                      )}
                      <small>{x.time}</small>
                    </div>
                    <p>{x.subject}</p>
                    <div className="flex between">
                      <Tag value={x.status} />
                      {x.unread && <i className="unread" />}
                    </div>
                  </div>
                </button>
              ))}
          {!(mail ? letters : items).length && (
            <div className="empty">Keine Nachrichten</div>
          )}
        </div>
      </aside>
      {mail || !items.length ? (
        <div className="empty wide">
          {live && !artists.length && !mail ? (
            <div className="onboard">
              <h1>Die erste Anfrage</h1>
              <p>
                Verbinde dein IMAP-Postfach oder importiere eine EML-Datei.
                Deine Mails bleiben im Original unverändert.
              </p>
              <button className="btn primary" onClick={review}>
                Mail-Sichtung öffnen
              </button>
            </div>
          ) : mail && letters.length ? (
            'Nachricht auswählen'
          ) : (
            'Keine Nachrichten in dieser Ansicht'
          )}
        </div>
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

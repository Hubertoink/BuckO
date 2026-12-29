import { SlotMail } from './EventMail'
import { Marketing, progress, usePromotions } from './Marketing'
import { Megaphone, ArrowDownUp, ChevronDown } from 'lucide-react'
import { bookingRows, orders, type Order } from './bookingRows'
import { useState, useEffect, useMemo } from 'react'
import { Dialog, Popover } from '@mui/material'
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Mail,
  LayoutGrid,
  List,
  Plus,
} from 'lucide-react'
import {
  calendarColors,
  kinds,
  dateKey,
  day,
  pretty,
  today,
  useDB,
  type Slot,
} from './data'
import { live } from './mode'
import { useServer } from './Workspace'
import { BandBin } from './BandRemoval'
import { AddBand, SuggestionMenu, Proposal, pendingHint } from './Bands'
import {
  bandLetters,
  CoverPicker,
  useLetters,
  SourceMail,
} from './Correspondence'
import { Photo } from './Player'
import {
  SearchBox,
  Menu,
  WindowClose,
  Icon,
  Rating,
  Status,
  type Actions,
} from './shared'

const monthNames = Array.from({ length: 12 }, (_, i) =>
  new Date(2000, i, 1).toLocaleDateString('de-DE', { month: 'long' }),
)

function MonthPicker({
  first,
  setMonth,
}: {
  first: Date
  setMonth: (date: string) => void
}) {
  const events = useDB((s) => s.events)
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null)
  const year = first.getFullYear()
  const [shown, show] = useState(year)
  const counts = useMemo(() => {
    const months = monthNames.map(() => kinds.map(() => 0))
    if (anchor) {
      for (const event of events) {
        if (!event.date.startsWith(shown + '-')) continue
        const row = months[Number(event.date.slice(5, 7)) - 1]
        if (row) row[event.kind]++
      }
    }
    return months
  }, [anchor, events, shown])
  return (
    <>
      <h1 aria-live="polite">
        <button
          className="monthTrigger"
          title="Monat und Jahr auswählen"
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          onClick={(e) => {
            show(year)
            setAnchor(e.currentTarget)
          }}
        >
          {monthNames[first.getMonth()]} <span>{year}</span>
          <ChevronDown />
        </button>
      </h1>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{
          paper: {
            className: 'monthPicker',
            role: 'dialog',
            'aria-label': 'Monat und Jahr auswählen',
          },
        }}
      >
        <div className="monthYear flex">
          <button
            aria-label="Vorheriges Jahr"
            disabled={shown <= 1000}
            onClick={() => show(shown - 1)}
          >
            <ChevronLeft />
          </button>
          <strong aria-live="polite">{shown}</strong>
          <button
            aria-label="Nächstes Jahr"
            disabled={shown >= 9999}
            onClick={() => show(shown + 1)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="monthGrid">
          {monthNames.map((name, i) => {
            const selected = shown === year && i === first.getMonth()
            const summary = counts[i]
              .flatMap((n, k) => (n ? [kinds[k] + ' · ' + n] : []))
              .join(', ')
            return (
              <button
                key={name}
                aria-pressed={selected}
                aria-description={summary || 'Keine Termine'}
                title={summary || 'Keine Termine'}
                onClick={() => {
                  setMonth(dateKey(new Date(shown, i, 1)))
                  setAnchor(null)
                }}
              >
                {name}
                <span aria-hidden="true">
                  {counts[i].map(
                    (n, k) =>
                      n > 0 && (
                        <i key={k} style={{ background: calendarColors[k] }} />
                      ),
                  )}
                </span>
              </button>
            )
          })}
        </div>
        <div className="monthKey flex">
          {kinds.map((kind, k) => (
            <span key={kind}>
              <i style={{ background: calendarColors[k] }} />
              {kind}
            </span>
          ))}
        </div>
      </Popover>
    </>
  )
}

export function Calendar({
  a,
  month,
  setMonth,
}: {
  a: Actions
  month: string
  setMonth: (d: string) => void
}) {
  const { events, artists } = useDB()
  const threads = useLetters((s) => s.threads)
  const ideas = threads.filter((t) => pendingHint(t, events, artists))
  const [visible, toggle] = useState([true, true, true])
  const [selection, select] = useState('')
  const { links, save } = usePromotions()
  const nights = useMemo(() => {
    const nights = new Map<string, Slot[]>()
    for (const s of events
      .filter((e) => e.kind === 2)
      .sort((a, b) => a.time.localeCompare(b.time))) {
      if (!nights.has(s.date)) nights.set(s.date, [])
      nights.get(s.date)!.push(s)
    }
    return nights
  }, [events])
  const openDates = [...nights.keys()]
    .filter(
      (d) => d.slice(0, 7) === month.slice(0, 7) && progress(links[d]) < 3,
    )
    .sort()
  useEffect(() => select(''), [month])
  const first = day(month.slice(0, 7) + '-01'),
    year = first.getFullYear(),
    m = first.getMonth()
  const offset = (first.getDay() + 6) % 7
  const count = 42
  const move = (by: number) => setMonth(dateKey(new Date(year, m + by, 1)))
  return (
    <div className="calendar view">
      <div className="viewtitle flex">
        <MonthPicker first={first} setMonth={setMonth} />
        <Icon label="Vorheriger Monat" run={() => move(-1)}>
          <ChevronLeft />
        </Icon>
        <Icon label="Nächster Monat" run={() => move(1)}>
          <ChevronRight />
        </Icon>
        <button className="btn" onClick={() => setMonth(today)}>
          Heute
        </button>
        <span className="grow" />
        <button className="btn primary" onClick={() => a.plan(month)}>
          <Plus />
          Termin planen
        </button>
      </div>
      <div className="legend flex">
        <SuggestionMenu items={ideas} done={setMonth} />
        {kinds.map((k, i) => (
          <button
            key={k}
            className={visible[i] ? '' : 'off'}
            onClick={() => toggle(visible.map((v, j) => (i === j ? !v : v)))}
          >
            <i style={{ background: calendarColors[i] }} />
            {k}
          </button>
        ))}
        <button
          className="promoFilter"
          aria-pressed={selection === 'list'}
          onClick={() => select(selection === 'list' ? '' : 'list')}
        >
          <Megaphone />
          Marketing offen · {openDates.length}
        </button>
      </div>
      <div className="calendarBody">
        <div className="gridScroll" key={month}>
          <div className="grid">
            {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => (
              <small key={d}>{d}</small>
            ))}
            {Array.from({ length: count }, (_, i) => {
              const date = new Date(year, m, i - offset + 1),
                key = dateKey(date)
              return (
                <div
                  className={
                    'day ' +
                    (selection === key ? 'promoActive ' : '') +
                    (date.getMonth() !== m ? 'dim' : '')
                  }
                  key={key}
                >
                  <button
                    className={today === key ? 'daynum today' : 'daynum'}
                    aria-label={'Termin am ' + pretty(key)}
                    onClick={() => a.plan(key)}
                  >
                    <span>
                      <em>
                        {date.toLocaleDateString('de-DE', {
                          weekday: 'short',
                        })}{' '}
                      </em>
                      {date.getDate()}
                    </span>
                    <Plus />
                  </button>
                  {visible[2] && nights.has(key) && (
                    <button
                      className={
                        'promoScore' +
                        (progress(links[key]) === 3 ? ' complete' : '')
                      }
                      title="Marketing öffnen"
                      aria-label={
                        'Marketing am ' +
                        pretty(key) +
                        ' · ' +
                        progress(links[key]) +
                        ' von 3 Links'
                      }
                      onClick={() => select(key)}
                    >
                      <Megaphone />
                      {progress(links[key])}/3
                    </button>
                  )}
                  {ideas
                    .filter((t) => t.hint?.date === key)
                    .map((t) => (
                      <Proposal
                        calendar
                        key={t.id}
                        thread={t}
                        done={setMonth}
                      />
                    ))}
                  {events
                    .filter((s) => s.date === key && visible[s.kind])
                    .sort((a, b) => a.time.localeCompare(b.time))
                    .map((s) => (
                      <button
                        key={s.id}
                        className="event"
                        style={{ background: calendarColors[s.kind] }}
                        onClick={() =>
                          s.kind === 2 ? select(key) : a.plan(key, s.id, s.band)
                        }
                      >
                        <strong>{artists[s.band].name}</strong>
                        <span>
                          {s.time} · {kinds[s.kind]}
                        </span>
                      </button>
                    ))}
                </div>
              )
            })}
          </div>
        </div>
        <Marketing
          {...{ selection, select, nights, openDates, links, save, a }}
        />
      </div>
    </div>
  )
}

export function Planner({
  initial,
  close,
  done,
}: {
  initial: Slot
  close: () => void
  done: (date: string) => void
}) {
  const { events, artists, saveSlot } = useDB()
  const [s, set] = useState(initial)
  const [action, ask] = useState<'confirm' | 'remove' | null>(null)
  const removing = action === 'remove'
  const target = removing ? initial : s
  const dismiss = () => ask(null)
  const origin = useLetters((state) =>
    s.sourceMail
      ? state.threads.find((t) => t.messages.some((m) => m.id === s.sourceMail))
      : undefined,
  )
  const existing = events.some((x) => x.id === s.id)
  const other = events.filter((e) => e.id !== s.id && e.date === s.date)
  const duplicate = other.some((e) => e.band === s.band)
  const conflict = other.some(
    (e) => e.kind === 2 && e.role === s.role && e.time === s.time,
  )
  const block = duplicate || (s.kind === 2 && conflict)
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (block) return
        if (s.kind === 2) {
          ask('confirm')
          return
        }
        saveSlot(s)
        done(s.date)
      }}
    >
      <div className="flex between">
        <h2>{existing ? 'Termin bearbeiten' : 'Termin planen'}</h2>
        {origin && s.sourceMail && (
          <SourceMail thread={origin} source={s.sourceMail} history />
        )}
      </div>
      {existing && initial.kind !== 2 && <SlotMail slot={initial} />}
      {origin?.verdict?.status === 'open' && (
        <p>KI zum Mailverlauf · Keine eindeutige Zusage.</p>
      )}
      {live && !existing && <AddBand done={(i) => set({ ...s, band: i })} />}
      <label>
        Artist
        <select
          disabled={existing}
          value={s.band}
          onChange={(e) => set({ ...s, band: +e.target.value })}
        >
          {artists
            .filter((x) => (!x.deleted && x.group === x.id) || s.band === x.id)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
      </label>
      <div className="flex pair">
        <label>
          Datum
          <input
            required
            type="date"
            value={s.date}
            onChange={(e) => set({ ...s, date: e.target.value })}
          />
        </label>
        <label>
          Beginn
          <input
            type="time"
            required
            value={s.time}
            onChange={(e) => set({ ...s, time: e.target.value })}
          />
        </label>
      </div>
      <label>
        Slot
        <select
          value={s.role}
          onChange={(e) => set({ ...s, role: e.target.value })}
        >
          {['Headliner', 'Support', 'Co-Headliner', 'DJ-Set'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <div className="choice flex">
        {kinds.map((k, i) => (
          <button
            type="button"
            key={k}
            style={
              s.kind === i
                ? { background: calendarColors[i], color: '#111' }
                : {}
            }
            onClick={() => set({ ...s, kind: i })}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="info">
        {s.kind === 2
          ? 'Bestätigter Slot. Der Booking-Status bleibt separat.'
          : s.kind === 1
            ? 'Unverbindliche Vormerkung. Es wird keine Zusage verschickt.'
            : 'Ein Wunschdatum aus einer Anfrage reserviert keinen Slot.'}
      </div>
      {other.length > 0 && (
        <div className="alert">
          Auch an diesem Tag
          {other.map((x) => (
            <div key={x.id}>
              {artists[x.band].name} · {x.role} · {x.time} · {kinds[x.kind]}
            </div>
          ))}
        </div>
      )}
      {block && (
        <p className="alert">
          {duplicate
            ? 'Für diesen Artist gibt es bereits einen Eintrag an diesem Tag.'
            : 'Dieser Slot ist bereits bestätigt. Wähle eine andere Uhrzeit oder Rolle.'}
        </p>
      )}
      <div className="flex bottom">
        {existing && (
          <button
            type="button"
            className="danger"
            onClick={() => ask('remove')}
          >
            Entfernen
          </button>
        )}
        <span className="grow" />
        <button type="button" className="btn" onClick={close}>
          Abbrechen
        </button>
        <button type="submit" className="btn primary" disabled={block}>
          Speichern
        </button>
      </div>
      <Dialog
        className="dialog slotDecision"
        open={action !== null}
        onClose={dismiss}
        maxWidth="xs"
        fullWidth
        aria-labelledby="slot-question"
        aria-describedby="slot-summary slot-result"
      >
        <WindowClose label="Zurück zur Bearbeitung" run={dismiss} />
        {action && (
          <div className="form" data-slot-action={action}>
            <h2 id="slot-question">
              {removing ? 'Termin entfernen?' : 'Termin bestätigen?'}
            </h2>
            <div id="slot-summary">
              <strong>{artists[target.band].name}</strong>
              <span className="flex">
                <CalendarDays />
                {pretty(target.date)} · {target.time} Uhr
              </span>
              <span>{target.role}</span>
            </div>
            <p id="slot-result">
              {removing
                ? 'Der Termin wird aus dem Kalender entfernt.'
                : 'Der Termin wird verbindlich im Kalender bestätigt.'}{' '}
              Es wird keine E-Mail verschickt.
            </p>
            {!removing && block && (
              <p role="alert">
                Dieser Termin ist inzwischen belegt. Bitte prüfe die Auswahl.
              </p>
            )}
            <div className="flex bottom">
              <button type="button" className="btn" autoFocus onClick={dismiss}>
                Abbrechen
              </button>
              <button
                type="button"
                className={removing ? 'btn removeSlot' : 'btn primary'}
                disabled={removing ? !existing : block}
                onClick={() => {
                  saveSlot(target, removing)
                  done(target.date)
                }}
              >
                {removing ? (
                  <>
                    <Trash2 />
                    Termin entfernen
                  </>
                ) : (
                  <>
                    <Check />
                    Termin bestätigen
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </form>
  )
}

const artistOrders = {
  recent: 'Letzte Anfrage',
  name: 'Alphabet A–Z',
  reverse: 'Alphabet Z–A',
  rating: 'Beste Bewertung',
  city: 'Stadt A–Z',
}
type ArtistOrder = keyof typeof artistOrders
const names = new Intl.Collator('de', { numeric: true, sensitivity: 'base' })

function ArtistActivity({ group }: { group: number }) {
  const state = useServer((s) => s.activity?.artists?.[group]?.state)
  if (!state) return null
  const label =
    state === 'running'
      ? 'KI prüft …'
      : state === 'done'
        ? 'KI-Prüfung fertig'
        : 'Prüfung fehlgeschlagen'
  return (
    <small className="artistActivity" data-state={state} role="status">
      {label}
    </small>
  )
}
export function Directory({ a, bookings }: { a: Actions; bookings: boolean }) {
  const { artists, events } = useDB()
  const [q, set] = useState('')
  const [list, setList] = useState(
    () => localStorage.getItem('bucko.artistView') === 'list',
  )
  const [sort, setSort] = useState<Order>(() => {
    const saved = localStorage.getItem('bucko.bookingOrder')
    return saved && Object.hasOwn(orders, saved) ? (saved as Order) : 'next'
  })
  const [artistOrder, setArtistOrder] = useState<ArtistOrder>(() => {
    const saved = localStorage.getItem('bucko.artistOrder')
    return saved && Object.hasOwn(artistOrders, saved)
      ? (saved as ArtistOrder)
      : 'recent'
  })
  const catalogue = useLetters()
  const latest = useMemo(() => {
    const dates = new Map<number, number>()
    if (bookings || artistOrder !== 'recent' || !live) return dates
    for (const b of artists) {
      if (b.deleted) continue
      // Older imports may have a receipt date but no archived letter.
      if (
        b.receivedAt &&
        (!b.receivedId ||
          (!catalogue.inbox.has(b.receivedId) &&
            !catalogue.deleted.has(b.receivedId)))
      )
        dates.set(
          b.group,
          Math.max(dates.get(b.group) ?? 0, Date.parse(b.receivedAt) || 0),
        )
      if (b.id !== b.group) continue
      const last = bandLetters(b, artists, catalogue)[0]
      if (last)
        dates.set(
          b.group,
          Math.max(dates.get(b.group) ?? 0, Date.parse(last.stamp) || 0),
        )
    }
    return dates
  }, [artists, catalogue, bookings, artistOrder])
  const [period, setPeriod] = useState('all')
  const periods = new Map([
    ['all', 'Alle Zeiträume'],
    ['future', 'Ab heute'],
    ['past', 'Vergangen'],
    ['none', 'Ohne Termin'],
  ])
  for (const year of [...new Set(events.map((e) => e.date.slice(0, 4)))]
    .sort()
    .reverse())
    periods.set(year, year)
  const selected = periods.has(period) ? period : 'all'
  const filtered = artists.filter(
    (b) =>
      !b.deleted &&
      (bookings || b.group === b.id) &&
      [b.name, ...b.bandTags, b.city]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
  )
  if (!bookings)
    filtered.sort((a, b) => {
      const byName = names.compare(a.name, b.name)
      switch (artistOrder) {
        case 'recent':
          return (latest.get(b.id) ?? 0) - (latest.get(a.id) ?? 0)
        case 'rating':
          return b.rating - a.rating || byName
        case 'city':
          return (
            Number(!a.city) - Number(!b.city) ||
            names.compare(a.city, b.city) ||
            byName
          )
        case 'reverse':
          return -byName
        case 'name':
          return byName
      }
    })
  const rows = bookings
    ? bookingRows(filtered, events, dateKey(new Date()), selected, sort)
    : []
  return (
    <div className={'view directory enter' + (bookings ? ' bookingsView' : '')}>
      <div className="viewtitle flex">
        <h1>{bookings ? 'Bookings' : 'Artists'}</h1>
        <AddBand />
        {!bookings && live && <BandBin />}
        <span className="grow" />
        {bookings && (
          <div className="bookingTools flex">
            <Menu
              label={'Zeitraum · ' + periods.get(selected)}
              title={
                <>
                  <CalendarDays />
                  {periods.get(selected)}
                  <ChevronDown />
                </>
              }
              items={[...periods].map(([key, title]) => [
                title,
                () => setPeriod(key),
                selected === key,
              ])}
            />
            <Menu
              label={'Sortieren · ' + orders[sort]}
              title={
                <>
                  <ArrowDownUp />
                  {orders[sort]}
                  <ChevronDown />
                </>
              }
              items={(Object.keys(orders) as Order[]).map((key) => [
                orders[key],
                () => {
                  setSort(key)
                  localStorage.setItem('bucko.bookingOrder', key)
                },
                sort === key,
              ])}
            />
          </div>
        )}
        <div className="directoryTools">
          {!bookings && (
            <div className="artistSort">
              <Menu
                label={'Sortieren · ' + artistOrders[artistOrder]}
                title={
                  <>
                    <ArrowDownUp />
                    <ChevronDown />
                  </>
                }
                items={(Object.keys(artistOrders) as ArtistOrder[]).map(
                  (key) => [
                    artistOrders[key],
                    () => {
                      setArtistOrder(key)
                      localStorage.setItem('bucko.artistOrder', key)
                    },
                    artistOrder === key,
                  ],
                )}
              />
            </div>
          )}
          {!bookings && (
            <div className="artistView flex" role="group" aria-label="Ansicht">
              {[
                { label: 'Galerieansicht', icon: LayoutGrid, isList: false },
                { label: 'Listenansicht', icon: List, isList: true },
              ].map(({ label, icon: Symbol, isList }) => (
                <button
                  type="button"
                  key={label}
                  aria-label={label}
                  title={label}
                  aria-pressed={list === isList}
                  onClick={() => {
                    setList(isList)
                    localStorage.setItem(
                      'bucko.artistView',
                      isList ? 'list' : 'grid',
                    )
                  }}
                >
                  <Symbol />
                </button>
              ))}
            </div>
          )}
          <SearchBox
            placeholder="Band, Genre oder Stadt"
            value={q}
            change={set}
          />
        </div>
      </div>
      {!(bookings ? rows : filtered).length && (
        <div className="empty">Keine Treffer</div>
      )}
      {bookings ? (
        <div className="table">
          {rows.map(({ band: b, slot: e }) => {
            return (
              <div
                key={e ? 'slot-' + e.id : 'band-' + b.id}
                className="booking"
              >
                <button className="flex" onClick={() => a.profile(b.id)}>
                  <div className="thumb">
                    <Photo id={b.id} />
                  </div>
                  <strong>{b.name}</strong>
                </button>
                <Status b={b} />
                <div>
                  {e ? (
                    <button
                      key={e.id}
                      className="slotLink"
                      onClick={() => a.plan(e.date, e.id, b.id)}
                    >
                      <i style={{ background: calendarColors[e.kind] }} />
                      {pretty(e.date)} · {e.time} · {kinds[e.kind]}
                    </button>
                  ) : (
                    <span className="muted">Ohne Termin</span>
                  )}
                </div>
                <div className="flex">
                  <Icon
                    label="Termin planen"
                    run={() => a.plan(undefined, undefined, b.id)}
                  >
                    <CalendarDays />
                  </Icon>
                  {!b.manual && (
                    <Icon label="Zur Nachricht" run={() => a.select(b.id)}>
                      <Mail />
                    </Icon>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : list ? (
        <ul className="artistList">
          {filtered.map((b) => (
            <li key={b.id}>
              <button
                className="artistSummary"
                onClick={() => a.profile(b.id)}
                title={[b.name, b.city, ...b.bandTags]
                  .filter(Boolean)
                  .join(' · ')}
              >
                <span className="thumb">
                  <Photo id={b.id} />
                </span>
                <strong>
                  {b.name}
                  <ArtistActivity group={b.group} />
                </strong>
                <span>{b.city}</span>
                <span>{b.bandTags.join(' · ')}</span>
              </button>
              <Rating b={b} />
              {!b.manual && (
                <Icon label="Zur Nachricht" run={() => a.select(b.id)}>
                  <Mail />
                </Icon>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="gallery">
          {filtered.map((b) => (
            <div key={b.id}>
              <div className="coverWrap">
                <button className="portrait" onClick={() => a.profile(b.id)}>
                  <Photo id={b.id} />
                  <ArtistActivity group={b.group} />
                  <span className="expand">
                    <ArrowUpRight />
                  </span>
                  <span className="caption">
                    <strong>{b.name}</strong>
                    <span>{[b.city, ...b.bandTags].join(' · ')}</span>
                  </span>
                </button>
                {live && <CoverPicker b={b} />}
              </div>
              <div className="flex between">
                <Rating b={b} />
                {!b.manual && (
                  <Icon label="Zur Nachricht" run={() => a.select(b.id)}>
                    <Mail />
                  </Icon>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

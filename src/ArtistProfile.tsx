import { useRef, useState } from 'react'
import { Dialog, Popover } from '@mui/material'
import {
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  History,
  Globe,
  ArrowUpRight,
  Inbox,
  Layers,
  Mail,
  Pencil,
  Reply,
  Check,
} from 'lucide-react'
import { useDB, type Band, pretty, states, kinds, calendarColors } from './data'
import { Icon, Rating, Tag, WindowClose, type Actions } from './shared'
import { BandContact, BandName } from './BandContact'
import { City } from './MailOrganization'
import { Genres } from './Genres'
import { Photo } from './Player'
import { RemoveBand } from './BandRemoval'
import {
  bandLetters,
  bandImages,
  BandPhotos,
  BandRuleTags,
  CoverPicker,
  ImageViewer,
  replyTarget,
  SourceMail,
  useLetters,
  WebCover,
} from './Correspondence'
import { locationFor, useMaterials } from './materialFiles'
import { Materials } from './Materials'
import { Research, ResearchShortcut, useResearch } from './Research'
import { PressEditor, PressSources, type Draft } from './Press'
import { ProfileLinks, useProfileLinks } from './ArtistLinks'

function BookingStatus({ b }: { b: Band }) {
  const patch = useDB((s) => s.patch)
  const [anchor, set] = useState<HTMLElement | null>(null)
  const [confirm, ask] = useState(false)
  const close = () => {
    set(null)
    ask(false)
  }
  function change(status: number) {
    if (status !== b.status)
      patch(b.id, { status }, states[b.status] + ' → ' + states[status])
    close()
  }
  return (
    <>
      <button
        className="profileStatus flex"
        title="Booking-Status ändern"
        aria-label="Booking-Status"
        aria-expanded={!!anchor}
        aria-haspopup="dialog"
        onClick={(e) => set(e.currentTarget)}
      >
        <Tag value={b.status} />
        <ChevronDown />
      </button>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            className: 'profilePop statusOptions',
            role: 'dialog',
            'aria-label': 'Booking-Status wählen',
          },
        }}
      >
        {confirm ? (
          <div className="confirmStatus">
            <strong>Booking zusagen?</strong>
            <p>
              Kalendertermine bleiben unverändert. Es wird keine Mail
              verschickt.
            </p>
            <div className="flex between">
              <button className="btn" onClick={close}>
                Abbrechen
              </button>
              <button className="btn primary" onClick={() => change(6)}>
                Zusagen
              </button>
            </div>
          </div>
        ) : (
          states.map((state, i) => (
            <button
              key={state}
              className="flex between"
              aria-pressed={i === b.status}
              onClick={() =>
                i === 6 && b.status !== 6 ? ask(true) : change(i)
              }
            >
              <Tag value={i} />
              {b.status === i && <Check />}
            </button>
          ))
        )}
      </Popover>
    </>
  )
}

function BookingHistory({ b }: { b: Band }) {
  const [open, show] = useState(false)
  const cat = useLetters()
  const artists = useDB((s) => s.artists)
  const incoming = new Set(open ? bandLetters(b, artists, cat) : [])
  const linked = new Set(
    [...incoming]
      .map((m) => cat.byLetter.get(m.id)?.thread)
      .filter((t) => t !== undefined),
  )
  const messages = [...linked]
    .flatMap((thread) =>
      thread.messages
        .filter((m) => m.sent || incoming.has(m))
        .map((m) => ({ m, thread })),
    )
    .sort((a, b) => a.m.stamp.localeCompare(b.m.stamp) || a.m.id - b.m.id)
  return (
    <>
      <Icon label="Booking-Verlauf" run={() => show(true)}>
        <History />
      </Icon>
      <Dialog
        className="dialog bookingHistory"
        open={open}
        onClose={() => show(false)}
        maxWidth="sm"
        fullWidth
      >
        <WindowClose run={() => show(false)} />
        <div className="form">
          <h2>Booking-Verlauf</h2>
          {linked.size === 1 && <p>{messages[0]?.m.subject}</p>}
          {messages.map(({ m, thread }) => (
            <SourceMail key={m.id} thread={thread} source={m.id}>
              {m.sent ? <Reply /> : <Mail />}
              <span>
                <strong>
                  {m.sent ? 'Du' : m.sender || m.email} ·{' '}
                  {new Date(m.stamp).toLocaleString('de-DE', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </strong>
                {(linked.size !== 1 || !m.preview) && (
                  <span>{m.subject || 'Ohne Betreff'}</span>
                )}
                {m.preview && <small>{m.preview}</small>}
              </span>
              <ChevronRight />
            </SourceMail>
          ))}
          {!messages.length && <p>Keine verknüpften Mails.</p>}
          {!!b.history.length && (
            <details>
              <summary>Änderungen am Profil · {b.history.length}</summary>
              {b.history.map((x, i) => (
                <p key={i}>{x}</p>
              ))}
            </details>
          )}
        </div>
      </Dialog>
    </>
  )
}

function Booking({ b, a }: { b: Band; a: Actions }) {
  const { events, artists, patch } = useDB()
  const dates = events
    .filter((s) => artists[s.band]?.group === b.group)
    .sort((a, b) => a.date.localeCompare(b.date))
  const proposals = [...new Set(b.dates)]
    .filter((date) => !dates.some((s) => s.date === date))
    .sort()
  const scroll = proposals.length > 2
  const list = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState<'start' | 'end' | null>('start')
  function page(direction: number) {
    const el = list.current
    if (!el) return
    const step =
      el.children[1].getBoundingClientRect().top -
      el.children[0].getBoundingClientRect().top
    el.scrollBy({ top: direction * 2 * step })
  }
  return (
    <>
      <div className="flex between">
        <h3>Booking</h3>
        <BookingHistory b={b} />
      </div>
      <div className="flex between bookingRow">
        Status
        <BookingStatus b={b} />
      </div>
      <div className="flex between bookingRow">
        Bewertung
        <Rating b={b} />
      </div>
      {proposals.length > 0 && (
        <>
          {scroll && (
            <div className="suggestionCount flex between">
              <span>Mailvorschläge · {proposals.length}</span>
              <div className="flex">
                <button
                  aria-label="Frühere Mailvorschläge"
                  disabled={edge === 'start'}
                  onClick={() => page(-1)}
                >
                  <ChevronUp />
                </button>
                <button
                  aria-label="Spätere Mailvorschläge"
                  disabled={edge === 'end'}
                  onClick={() => page(1)}
                >
                  <ChevronDown />
                </button>
              </div>
            </div>
          )}
          <div
            className="profileSuggestions"
            ref={list}
            onScroll={({ currentTarget: el }) =>
              setEdge(
                el.scrollTop <= 1
                  ? 'start'
                  : el.scrollTop + el.clientHeight >= el.scrollHeight - 1
                    ? 'end'
                    : null,
              )
            }
            role="group"
            aria-label="Mailvorschläge"
            data-scroll={scroll}
          >
            {proposals.map((date) => (
              <button
                key={date}
                className="btn full"
                onClick={() => a.plan(date, undefined, b.id)}
              >
                <CalendarPlus />
                {pretty(date)}
                {!scroll && ' · Mailvorschlag'}
              </button>
            ))}
          </div>
        </>
      )}
      {dates.map((slot) => (
        <button
          className="btn full profileDate"
          key={slot.id}
          onClick={() => a.plan(slot.date, slot.id, b.id)}
          title={
            events
              .filter((e) => e.date === slot.date && e.id !== slot.id)
              .map((e) => artists[e.band]?.name + ' · ' + e.time)
              .join(', ') || 'Termin bearbeiten'
          }
        >
          <CalendarDays />
          <span className="grow">
            {pretty(slot.date)}
            <small style={{ color: calendarColors[slot.kind] }}>
              {slot.time} · {kinds[slot.kind]}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
      <button
        className={'btn full' + (dates.length ? ' extraDate' : '')}
        onClick={() => a.plan(undefined, undefined, b.id)}
      >
        <CalendarPlus />
        Termin planen
      </button>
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
    </>
  )
}

export function ArtistProfile({
  b,
  a,
  dismiss,
}: {
  b: Band
  a: Actions
  dismiss: () => void
}) {
  const { artists, patch } = useDB()
  const library = useMaterials(b.group)
  const research = useResearch(b)
  const [kitAnchor, setKitAnchor] = useState<HTMLDivElement | null>(null)
  const apps = research.found?.applications || []
  const profileLinks=useProfileLinks({b,items:library.items,applications:apps})
  const {website}=profileLinks
  const cat = useLetters()
  const [draft, edit] = useState<Draft>()
  const [anchor, set] = useState<HTMLElement | null>(null)
  const [index, show] = useState(-1)
  const [full, expand] = useState(false)
  const fresh = b.manual || (b.originalEmail && b.originalEmail !== b.email)
  const target = fresh ? undefined : replyTarget(cat, b.email, b.receivedId, b)
  const answer = cat.inbox
    .get(target?.inbound || 0)
    ?.messages.find((m) => m.sent && m.id === target?.answeredBy)
  const uploaded = library.items
    .filter((f) => f.mime.startsWith('image/'))
    .map((f) => {
      const href = locationFor(b.group, f.id)
      return { ...f, href, src: href + '/preview' }
    })
  const mailImages = bandImages(bandLetters(b, artists, cat), uploaded)
  const images = [...uploaded, ...mailImages]
  // Original texts remain in the sources. Only an explicitly saved profile
  // or a verified short description belongs on the overview.
  const bio = library.items.find((f) => f.category === 'bio' && f.summary)
  const auto = research.found?.profile
  const findings = cat.artistChecks?.[b.group] || []
  const checkedBio = findings.find((x) => x.summary)
  const reviewLinks = findings.some((x) => x.question || x.failed ||
    x.links.some(
      (l) =>
        !l.confirmed &&
        !b.researchDecisions?.some((d) => d.source === 'web:' + l.url),
    ),
  )
  const info: Draft =
    b.press ??
    (bio
      ? { text: bio.summary!, source: bio.name }
      : checkedBio?.summary
        ? {
            text: checkedBio.summary,
            source:
              checkedBio.scope === 'mail'
                ? checkedBio.pages?.length ? 'Kurzprofil aus Mails und Webquellen' : 'Kurzprofil aus Mails'
                : 'Kurzprofil aus Material',
          }
        : auto?.summary
          ? {
              text: auto.summary,
              source: 'Kurzprofil aus der Bewerbung',
              mail: auto.mail,
            }
          : { text: '', source: 'Eigener Text' })
  const text = (info.summary || info.text)
    .trim()
    .replace(/([^\n])\n(?=[^\n])/g, '$1 ')
  return (
    <aside
      className="inspector artistProfile"
      onLoad={(e) => {
        const img = e.target
        if (img instanceof HTMLImageElement)
          img.dataset.shape =
            img.naturalHeight > img.naturalWidth * 1.15
              ? 'tall'
              : img.naturalWidth > img.naturalHeight * 1.22
                ? 'wide'
                : 'square'
      }}
    >
      <div className="coverWrap">
        <div className="portrait">
          <Photo id={b.id} />
        </div>
        <div className="artistIdentity">
          <BandName band={b} />
          <div className="flex artistMeta">
            <City band={b} />
            <Genres b={b} />
          </div>
        </div>
        <CoverPicker b={b} />
        <ResearchShortcut band={b} research={research} />
        <div className="kitPrompt" ref={setKitAnchor} />
        <BandPhotos uploaded={uploaded} images={images} show={show} />
        <ImageViewer images={images} index={index} show={show} />
      </div>
      <div className="kit flex between">
        <div className="artistContacts flex">
          <BandContact
            band={b}
            toast={a.toast}
            compose={() => a.compose('contact', b.id)}
          />
          {website && <a className="artistWebsite flex" href={website.url} title={website.url} target="_blank" rel="noopener noreferrer">
            <Globe/><span>{website.text}</span><ArrowUpRight/>
          </a>}
        </div>
        <div className="flex pair">
          {!b.manual && (
            <button className="btn" onClick={() => a.select(b.id)}>
              <Inbox />
              Zur Mail
            </button>
          )}
          <button
            className="btn primary"
            disabled={!b.email}
            onClick={() => a.compose('reply', b.id)}
          >
            {fresh ? <Mail /> : <Reply />}
            {fresh
              ? 'Nachricht schreiben'
              : answer
                ? 'Weiterschreiben'
                : 'Antworten'}
          </button>
        </div>
      </div>
      <div className="artistColumns">
        <div className="artistContent">
          <div className="artistInfo">
            <div className="flex between">
              <h3>Bandinfo</h3>
              <Icon label="Bandinfo bearbeiten" run={() => edit(info)}>
                <Pencil />
              </Icon>
            </div>
            {text ? (
              <p>
                {full || text.length <= 270
                  ? text
                  : text.slice(0, 260).replace(/\s+\S*$/, '') + '…'}{' '}
                {text.length > 270 && (
                  <button onClick={() => expand(!full)}>
                    {full ? 'Weniger' : 'Mehr lesen'}
                  </button>
                )}
              </p>
            ) : (
              <button className="addInfo" onClick={() => edit(info)}>
                {auto?.status === 'pending' || auto?.status === 'running'
                  ? 'Kurzprofil wird geprüft …'
                  : 'Bandinfo ergänzen'}
              </button>
            )}
            <ProfileLinks b={b} data={profileLinks} />
          </div>
          <Materials
            kitAnchor={kitAnchor}
            b={b}
            library={library}
            applications={apps}
            mailImages={mailImages}
            showImage={show}
            onText={(text, source, summary) => edit({ text, source, summary })}
          />
        </div>
        <div className="artistBooking">
          <Booking b={b} a={a} />
          <button
            className="sourcesTrigger flex"
            onClick={(e) => set(e.currentTarget)}
            aria-haspopup="dialog"
            aria-expanded={!!anchor}
          >
            <Layers />
            <span className="grow">
              Quellen &amp; Zuordnung
              {b.automatic || reviewLinks ? ' · Prüfen' : ''}
            </span>
            <ChevronDown />
          </button>
          <Popover
            open={!!anchor}
            anchorEl={anchor}
            onClose={() => set(null)}
            anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
            transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            slotProps={{
              paper: {
                className: 'profilePop artistSources',
                role: 'dialog',
                'aria-label': 'Quellen & Zuordnung',
              },
            }}
          >
            <WindowClose run={() => set(null)} />
            <h3>Quellen &amp; Zuordnung</h3>
            {b.automatic && (
              <button
                className="btn"
                onClick={() =>
                  patch(b.id, { automatic: false }, 'KI-Zuordnung bestätigt')
                }
              >
                KI-Zuordnung bestätigen
              </button>
            )}
            <WebCover b={b} />
            {!b.press && !bio && auto?.status === 'failed' && (
              <p role="status">
                Kurzprofil fehlgeschlagen. Du kannst im Mailtext „Als Bandinfo
                prüfen“ wählen und die KI erneut starten.
              </p>
            )}
            {!b.press && !bio && auto?.status === 'empty' && (
              <p>Kein ausreichend belegtes Kurzprofil aus der Bewerbung.</p>
            )}
            <PressSources
              b={b}
              items={apps}
              review={(d) => {
                set(null)
                edit(d)
              }}
            />
            <BandRuleTags band={b} />
            <Research band={b} research={research} />
            <RemoveBand band={b} dismiss={dismiss} />
          </Popover>
        </div>
      </div>
      {draft && (
        <PressEditor initial={draft} b={b} close={() => edit(undefined)} />
      )}
    </aside>
  )
}

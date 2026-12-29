import { useEffect, useState } from 'react'
import { Popover } from '@mui/material'
import { WindowClose } from './shared'
import {
  Globe,
  Mail,
  Files,
  ChevronDown,
  Sparkles,
  LoaderCircle,
  Check,
  X,
  Pencil,
  Undo2,
} from 'lucide-react'
import { type Band, type ResearchDecision, useDB } from './data'
import {
  api,
  flushWorkspace,
  useServer,
  type ArtistOperation,
} from './Workspace'
import {
  SmartLink,
  SourceMail,
  useLetters,
  loadLetters,
} from './Correspondence'
import type { Application } from './Press'

type Facts = { city: string; genres: string[] }
type Match = Facts & { confirmed: boolean }
type Scope = ArtistOperation['scope']
type Findings = {
  operation?: ArtistOperation
  progress?: {
    state: 'running' | 'failed' | 'done' | 'disabled'
    count: number
  }
  applications?: Application[]
  profile?: {
    status: 'pending' | 'running' | 'failed' | 'empty' | 'ready'
    summary?: string | null
    mail: number
  } | null
  status: 'idle' | 'queued' | 'running' | 'done' | 'failed'
  local: (Match & { id: number; thread: number; links: string[] })[]
  nameHint?: string
  web: (Match & { url: string; alias?: string })[]
}
const isBusy = (f?: Findings) =>
  f?.status === 'queued' || f?.status === 'running'
export function useResearch(b: Band) {
  const threads = useLetters((s) => s.threads)
  const [found, set] = useState<Findings>()
  const [error, warn] = useState(false)
  const [start, begin] = useState(false)
  const [revision, retry] = useState(0)
  const background = useServer((s) => s.activity?.artists?.[b.group])
  const [requested, choose] = useState<Scope>()
  const scope =
    requested ||
    found?.operation?.scope ||
    background?.scope ||
    (isBusy(found) ? 'web' : undefined)
  const busy =
    start ||
    isBusy(found) ||
    found?.progress?.state === 'running' ||
    found?.operation?.state === 'running' ||
    (!found && background?.state === 'running')
  useEffect(() => {
    let active = true,
      timer = 0
    async function load() {
      try {
        await flushWorkspace()
        const data: Findings = await api('research/' + b.group)
        if (!active) return
        set(data)
        warn(false)
        if (
          isBusy(data) ||
          data.operation?.state === 'running' ||
          data.progress?.state === 'running' ||
          data.profile?.status === 'pending' ||
          data.profile?.status === 'running'
        )
          timer = window.setTimeout(
            load,
            isBusy(data) || data.progress?.state === 'running' ? 2400 : 5000,
          )
      } catch {
        if (active) {
          warn(true)
          set(undefined)
        }
      }
    }
    void load()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [
    b.group,
    b.name,
    b.email,
    b.city,
    b.website,
    b.researchDecisions,
    b.press,
    threads,
    revision,
    background?.state,
  ])
  async function search(mode: Scope = 'web') {
    if (busy) return
    choose(mode)
    warn(false)
    begin(true)
    try {
      await flushWorkspace()
      const result = await api(
        'research/' + b.group,
        mode === 'web' ? {} : { action: 'inspect', scope: mode },
      )
      set({
        status:
          mode === 'web' || mode === 'all' ? 'queued' : found?.status || 'idle',
        progress:
          mode === 'web'
            ? undefined
            : result.progress || { state: 'running', count: 0 },
        applications: found?.applications,
        profile: found?.profile,
        local: found?.local || [],
        web: mode === 'web' || mode === 'all' ? [] : found?.web || [],
      })
      retry((n) => n + 1)
    } catch {
      warn(true)
    } finally {
      begin(false)
    }
  }
  const progress = found?.progress?.state
  useEffect(() => {
    if (
      scope &&
      scope !== 'web' &&
      (progress === 'done' || progress === 'failed')
    )
      void loadLetters().catch(() => warn(true))
  }, [scope, progress])
  return { found, busy, error, search, retry, scope }
}
type ResearchProps = {
  band: Band
  research: ReturnType<typeof useResearch>
}

export function ResearchShortcut({ band, research }: ResearchProps) {
  const [anchor, set] = useState<HTMLButtonElement | null>(null)
  const configured = useServer((s) => s.config?.configured)
  const enabled = useServer((s) => s.config?.epk?.summary !== false)
  const [menu, showMenu] = useState(true)
  const recent = useServer((s) => s.activity?.artists?.[band.group]?.state)
  const label = research.busy
    ? 'Prüfung läuft …'
    : recent === 'done'
      ? 'Prüfung fertig'
      : recent === 'failed'
        ? 'Prüfung fehlgeschlagen'
        : 'KI-Recherche'
  const web = research.scope === 'web' || research.scope === 'all'
  const progress = research.found?.progress
  return (
    <>
      <button
        type="button"
        className="coverResearch flex"
        title={
          research.busy ? 'Laufende Recherche anzeigen' : 'Artist-Profil prüfen'
        }
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-busy={research.busy}
        data-result={recent}
        onClick={(e) => {
          set(e.currentTarget)
          showMenu(!research.busy)
        }}
      >
        {research.busy ? (
          <LoaderCircle />
        ) : recent === 'done' ? (
          <Check />
        ) : (
          <Sparkles />
        )}
        <span>{label}</span>
        {!research.busy && <ChevronDown className="researchArrow" />}
      </button>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => set(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            className: 'profilePop artistSources webResults',
            role: 'dialog',
            'aria-label': 'KI-Recherche',
          },
        }}
      >
        <WindowClose run={() => set(null)} label="KI-Recherche schließen" />
        {menu ? (
          <div className="artistCheckMenu">
            <h3>KI-Recherche</h3>
            {recent && recent !== 'running' && (
              <button className="flex" onClick={() => showMenu(false)}>
                <Check />
                <span>
                  Letzte Prüfung anzeigen
                  <small>
                    {recent === 'done' ? 'Abgeschlossen' : 'Fehlgeschlagen'}
                  </small>
                </span>
              </button>
            )}
            {(
              [
                [
                  'mail',
                  Mail,
                  'Mails erneut auswerten',
                  'Zugeordnete Bewerbungen und Antworten',
                ],
                [
                  'material',
                  Files,
                  'Pressematerial auswerten',
                  'Importierte Pressetexte und EPKs',
                ],
                [
                  'web',
                  Globe,
                  'Im Internet recherchieren',
                  'Öffentliche Künstlerprofile suchen',
                ],
                [
                  'all',
                  Sparkles,
                  'Komplettes Profil prüfen',
                  'Mails, Pressematerial und Websuche',
                ],
              ] as const
            ).map(([mode, Icon, title, detail]) => (
              <button
                type="button"
                className="flex"
                key={mode}
                disabled={
                  !configured || research.busy || (!enabled && mode !== 'web')
                }
                onClick={() => {
                  showMenu(false)
                  void research.search(mode)
                }}
              >
                <Icon />
                <span>
                  {title}
                  <small>{detail}</small>
                </span>
              </button>
            ))}
            {(!configured || !enabled) && (
              <p>
                Prüfe den OpenAI-Zugang und die Bandtext-Auswertung unter „KI
                &amp; Routinen“.
              </p>
            )}
          </div>
        ) : (
          <>
            {research.scope !== 'web' && (
              <div className="artistCheckNotice" role="status">
                <h3>
                  {research.scope === 'material'
                    ? 'Pressematerial'
                    : research.scope === 'mail'
                      ? 'Mailverlauf'
                      : 'Profilprüfung'}
                </h3>
                {research.error || progress?.state === 'failed'
                  ? 'Prüfung fehlgeschlagen. Bitte erneut versuchen.'
                  : progress?.state === 'disabled'
                    ? 'Bandtext-Auswertung deaktiviert.'
                    : research.busy
                      ? 'Die Prüfung läuft im Hintergrund. Du kannst das Profil schließen.'
                      : progress?.count
                        ? (progress.count === 1
                            ? 'Eine Quelle geprüft.'
                            : progress.count + ' Quellen geprüft.') +
                          ' Details unter „Quellen & Zuordnung“.'
                        : 'Keine passenden Texte oder Links gefunden.'}
              </div>
            )}
            {web && <Research band={band} research={research} webOnly />}
            {!research.busy && (
              <button className="checkBack" onClick={() => showMenu(true)}>
                Zurück zur Auswahl
              </button>
            )}
          </>
        )}
      </Popover>
    </>
  )
}
export function Research({
  band: b,
  research,
  webOnly = false,
}: ResearchProps & { webOnly?: boolean }) {
  const { found, busy, error, search, retry } = research
  const configured = useServer((s) => s.config?.configured)
  const threads = useLetters((s) => s.threads)
  const patch = useDB((s) => s.patch)
  const checks = useLetters((s) => s.artistChecks?.[b.group])
  const [website, urlInput] = useState<string | null>(null)
  const decisions = b.researchDecisions || []
  const reviewed = new Set(decisions.map((d) => d.source))
  function facts(f: Facts) {
    const city = !b.city && !b.cityEdited && f.city
    const genres = f.genres.filter(
      (g) => !b.bandTags.some((t) => t.toLowerCase() === g.toLowerCase()),
    )
    if (!city && !genres.length) return null
    return (
      <div className="factChoices">
        {city && (
          <button
            title="Herkunftsort übernehmen"
            onClick={() =>
              patch(
                b.id,
                { city, cityEdited: true },
                'Herkunft aus Recherche übernommen',
              )
            }
          >
            + Ort · {city}
          </button>
        )}
        {genres.map((g) => (
          <button
            key={g}
            title="Genre übernehmen"
            onClick={() =>
              patch(
                b.id,
                { bandTags: [...b.bandTags, g] },
                'Genre aus Recherche übernommen',
              )
            }
          >
            + {g}
          </button>
        ))}
      </div>
    )
  }
  function decide(source: string, decision?: ResearchDecision) {
    const next = decisions.filter((d) => d.source !== source)
    if (decision) next.unshift(decision)
    patch(
      b.id,
      { researchDecisions: next },
      decision
        ? decision.accepted
          ? 'Recherchetreffer zugeordnet'
          : 'Recherchetreffer verworfen'
        : 'Zuordnung zurückgesetzt',
    )
  }
  function actions(
    source: string,
    f: Facts & { alias?: string },
    links: string[],
  ) {
    const save = (accepted: boolean) =>
      decide(source, {
        source,
        links,
        alias: f.alias,
        accepted,
        city: f.city,
        genres: f.genres,
      })
    return (
      <div className="reviewActions flex">
        <button type="button" onClick={() => save(true)}>
          <Check />
          Zuordnen
        </button>
        <button type="button" onClick={() => save(false)}>
          <X />
          Verwerfen
        </button>
      </div>
    )
  }
  function mail(id: number, confirmed = false) {
    const thread = threads.find((t) => t.messages.some((m) => m.id === id))
    const m = thread?.messages.find((m) => m.id === id)
    if (!thread || !m) return <small>Mail nicht mehr verfügbar</small>
    return (
      <div className="flex">
        <div className="grow">
          {m.subject}
          <small>
            {confirmed && 'Name und Kontakt passen · '}
            {new Date(m.stamp).toLocaleDateString('de-DE')}
          </small>
        </div>
        <SourceMail thread={thread} source={m.id} />
      </div>
    )
  }
  function link(url: string, offer = false) {
    return (
      <div key={url} className="researchLink">
        <SmartLink item={{ url, text: url }} />
        {offer && !b.website && (
          <button
            type="button"
            onClick={() => patch(b.id, { website: url }, 'Website übernommen')}
          >
            Als Website
          </button>
        )}
      </div>
    )
  }
  const official = found?.web.find(
    (f) =>
      !f.alias &&
      f.confirmed &&
      b.website &&
      f.url.replace(/\/$/, '') === b.website.replace(/\/$/, ''),
  )
  const local = found?.local.filter((f) => !reviewed.has('mail:' + f.id)) || []
  return (
    <>
      <section className="research">
        <h3 className="flex">
          <Sparkles />
          {webOnly ? 'Webrecherche · ' + b.name : 'Bandrecherche'}
        </h3>
        {website === null ? (
          <div className="researchLink mainWebsite">
            {b.website && (
              <SmartLink item={{ url: b.website, text: b.website }} />
            )}
            <button
              type="button"
              title="Website bearbeiten"
              aria-label="Website bearbeiten"
              onClick={() => urlInput(b.website || '')}
            >
              {b.website ? <Pencil /> : '+ Website ergänzen'}
            </button>
            {b.website && (
              <button
                type="button"
                onClick={() => patch(b.id, { website: '' }, 'Website entfernt')}
              >
                Entfernen
              </button>
            )}
          </div>
        ) : (
          <form
            className="flex websiteEdit"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                urlInput(null)
              }
            }}
            onSubmit={(e) => {
              e.preventDefault()
              const field = e.currentTarget.querySelector('input')!
              let url = ''
              try {
                if (website.trim()) {
                  const dest = new URL(
                    website.includes('://')
                      ? website.trim()
                      : 'https://' + website.trim(),
                  )
                  if (
                    !['http:', 'https:'].includes(dest.protocol) ||
                    dest.username ||
                    dest.password ||
                    !dest.hostname.includes('.')
                  )
                    throw Error()
                  url = dest.href
                }
              } catch {
                field.setCustomValidity('Bitte eine gültige Website eintragen.')
                field.reportValidity()
                return
              }
              patch(b.id, { website: url }, 'Website bearbeitet')
              urlInput(null)
            }}
          >
            <input
              autoFocus
              aria-label="Öffentliche Website"
              placeholder="https://…"
              maxLength={600}
              value={website}
              onChange={(e) => {
                e.target.setCustomValidity('')
                urlInput(e.target.value)
              }}
            />
            <button className="icon" aria-label="Website speichern">
              <Check />
            </button>
            <button
              className="icon"
              type="button"
              aria-label="Abbrechen"
              onClick={() => urlInput(null)}
            >
              <X />
            </button>
          </form>
        )}
        {official && (
          <>
            {b.researchApplied && <small>Profil ergänzt</small>}
            {facts(official)}
          </>
        )}
        {!webOnly &&
          checks?.map((c) => (
            <details
              key={c.scope}
              open={c.links.some(
                (l) => !l.confirmed && !reviewed.has('web:' + l.url),
              )}
            >
              <summary>
                {c.scope === 'mail'
                  ? 'KI · Mailverlauf'
                  : 'KI · Pressematerial'}
              </summary>
              {c.checkedAt && <small>Zuletzt geprüft · {new Date(c.checkedAt).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})}</small>}
              {c.failed && <p>Letzter Versuch fehlgeschlagen. Hier siehst du die vorherigen Ergebnisse.</p>}
              {c.question && <p>{c.question}</p>}
              {c.warnings?.map((w,i)=><small key={i}>{w}</small>)}
              {c.pages?.map(url=><div key={url}>{link(url,false)}</div>)}
              {!!c.proof?.length&&<details><summary>Belege zur Bandinfo</summary>{c.proof.map((q,i)=><p key={i}>{q}</p>)}</details>}
              {c.lineup && <p>Besetzung · {c.lineup}</p>}
              {facts(c)}
              {c.links
                .filter((l) => !reviewed.has('web:' + l.url))
                .map((l) => (
                  <div className="finding" key={l.url}>
                    <small>
                      {l.confirmed
                        ? 'Automatisch zugeordnet'
                        : 'Zuordnung prüfen'}
                    </small>
                    {link(l.url, l.confirmed && !l.video)}
                    {typeof l.source === 'number' && l.source>0 && mail(l.source)}
                    {actions('web:' + l.url, { city: '', genres: [] }, [l.url])}
                  </div>
                ))}
              {!c.links.length && !c.lineup && !facts(c) && (
                <small>Keine weiteren Angaben gefunden.</small>
              )}
            </details>
          ))}
        {webOnly ? null : local.length ? (
          <details open={local.length <= 2}>
            <summary>Im Postfach · {local.length} Treffer</summary>
            {local.map((f) => (
              <div key={f.id} className="finding">
                {mail(f.id, f.confirmed)}
                {f.links
                  .filter((url) => url !== b.website)
                  .map((url) => link(url, f.confirmed))}
                {f.confirmed ? facts(f) : actions('mail:' + f.id, f, f.links)}
              </div>
            ))}
          </details>
        ) : found && !found.local.length ? (
          <small>Keine passende Mail gefunden.</small>
        ) : null}
        {found?.web
          .filter((f) => f !== official && !reviewed.has('web:' + f.url))
          .map((f) => (
            <div className="finding" key={f.url}>
              {f.alias ? (
                <>
                  <small>Abweichender Name auf der Website</small>
                  <strong>{f.alias}</strong>
                  <small>
                    Zuordnen verknüpft die Quelle. Der Profilname bleibt
                    erhalten.
                  </small>
                </>
              ) : (
                <small>{f.confirmed ? 'Bekannter Link' : 'Webfund'}</small>
              )}
              {link(f.url, f.confirmed)}
              {actions('web:' + f.url, f, [f.url])}
            </div>
          ))}
        {!webOnly && !!decisions.length && (
          <details className="reviewedSources">
            <summary>Geprüfte Treffer · {decisions.length}</summary>
            {decisions.map((d) => (
              <div className="finding" key={d.source}>
                <div className="flex between">
                  <small>{d.accepted ? 'Zugeordnet' : 'Verworfen'}</small>
                  <button
                    className="undoReview"
                    onClick={() => decide(d.source)}
                  >
                    <Undo2 />
                    Rückgängig
                  </button>
                </div>
                {d.alias && <strong>{d.alias}</strong>}
                {d.source.startsWith('mail:') &&
                  mail(Number(d.source.slice(5)))}
                {d.links.map((url) => link(url, d.accepted))}
                {d.accepted && facts(d)}
              </div>
            ))}
          </details>
        )}
        <div role="status">
          {error ? (
            <small>
              Recherche konnte nicht geladen werden.{' '}
              <button onClick={() => retry((n) => n + 1)}>Erneut laden</button>
            </small>
          ) : busy ? (
            <span className="flex">
              <LoaderCircle />
              Websuche läuft …
            </span>
          ) : found?.status === 'failed' ? (
            <small>
              Websuche fehlgeschlagen. Prüfe Modellzugriff und Kontingent.
            </small>
          ) : webOnly &&
            found?.status === 'done' &&
            found.web.length > 0 &&
            found.web.every(
              (f) => f === official || reviewed.has('web:' + f.url),
            ) ? (
            <small>
              Keine neuen Treffer. Geprüfte Quellen findest du unter „Quellen
              &amp; Zuordnung“.
            </small>
          ) : found?.status === 'done' && !found.web.length ? (
            <small>
              {b.website
                ? 'Die Website ist gespeichert. Die Suche konnte keine zusätzlichen Bandangaben belegen.'
                : 'Keine belegten Webtreffer gefunden.'}
              {found.nameHint &&
                ' Ist „' +
                  found.nameHint +
                  '“ der Bandname? Bei der nächsten Suche wird diese Variante mitgeprüft.'}
            </small>
          ) : null}
        </div>
        {configured && !busy && (
          <button className="btn" onClick={() => void search()}>
            <Globe />
            {found?.status === 'done'
              ? 'Erneut recherchieren'
              : 'Im Web recherchieren'}
          </button>
        )}
        {!configured && (
          <small>
            Für die Websuche hinterlege einen API-Key unter „KI & Routinen“.
          </small>
        )}
      </section>
    </>
  )
}

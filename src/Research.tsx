import { useEffect, useState } from 'react'
import {
  Globe,
  Sparkles,
  LoaderCircle,
  Check,
  X,
  Pencil,
  Undo2,
} from 'lucide-react'
import { type Band, type ResearchDecision, useDB } from './data'
import { api, flushWorkspace, useServer } from './Workspace'
import { SmartLink, SourceMail, useLetters } from './Correspondence'

type Facts = { city: string; genres: string[] }
type Match = Facts & { confirmed: boolean }
type Findings = {
  status: 'idle' | 'queued' | 'running' | 'done' | 'failed'
  local: (Match & { id: number; thread: number; links: string[] })[]
  nameHint?: string
  web: (Match & { url: string; alias?: string })[]
}
const isBusy = (f?: Findings) =>
  f?.status === 'queued' || f?.status === 'running'
export function Research({ band: b }: { band: Band }) {
  const configured = useServer((s) => s.config?.configured)
  const threads = useLetters((s) => s.threads)
  const patch = useDB((s) => s.patch)
  const [website, urlInput] = useState<string | null>(null)
  const decisions = b.researchDecisions || []
  const reviewed = new Set(decisions.map((d) => d.source))
  const [found, set] = useState<Findings>()
  const [error, warn] = useState(false)
  const [start, begin] = useState(false)
  const [revision, retry] = useState(0)
  const busy = start || isBusy(found)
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
        if (isBusy(data)) timer = window.setTimeout(load, 2400)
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
  }, [b.group, b.name, b.email, b.website, threads, revision])
  async function search() {
    begin(true)
    try {
      await flushWorkspace()
      await api('research/' + b.group, {})
      set({ status: 'queued', local: found?.local || [], web: [] })
      retry((n) => n + 1)
    } catch {
      warn(true)
    } finally {
      begin(false)
    }
  }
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
    <section className="research">
      <h3 className="flex">
        <Sparkles />
        Bandrecherche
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
      {local.length ? (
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
                  Zuordnen verknüpft die Quelle. Der Profilname bleibt erhalten.
                </small>
              </>
            ) : (
              <small>{f.confirmed ? 'Bekannter Link' : 'Webfund'}</small>
            )}
            {link(f.url, f.confirmed)}
            {actions('web:' + f.url, f, [f.url])}
          </div>
        ))}
      {!!decisions.length && (
        <details className="reviewedSources">
          <summary>Geprüfte Treffer · {decisions.length}</summary>
          {decisions.map((d) => (
            <div className="finding" key={d.source}>
              <div className="flex between">
                <small>{d.accepted ? 'Zugeordnet' : 'Verworfen'}</small>
                <button className="undoReview" onClick={() => decide(d.source)}>
                  <Undo2 />
                  Rückgängig
                </button>
              </div>
              {d.alias && <strong>{d.alias}</strong>}
              {d.source.startsWith('mail:') && mail(Number(d.source.slice(5)))}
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
        <button className="btn" onClick={search}>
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
  )
}

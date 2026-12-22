import { useEffect, useState } from 'react'
import { Globe, Sparkles, LoaderCircle } from 'lucide-react'
import { type Band, useDB } from './data'
import { api, flushWorkspace, useServer } from './Workspace'
import { SmartLink, SourceMail, useLetters } from './Correspondence'

type Facts = { city: string; genres: string[]; confirmed: boolean }
type Findings = {
  status: 'idle' | 'queued' | 'running' | 'done' | 'failed'
  local: (Facts & { id: number; thread: number; links: string[] })[]
  web: (Facts & { url: string })[]
}
const isBusy = (f?: Findings) =>
  f?.status === 'queued' || f?.status === 'running'
export function Research({ band: b }: { band: Band }) {
  const configured = useServer((s) => s.config?.configured)
  const threads = useLetters((s) => s.threads)
  const patch = useDB((s) => s.patch)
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
  function link(url: string) {
    return (
      <div className="researchLink">
        <SmartLink item={{ url, text: url }} />
        {!b.website && (
          <button
            onClick={() =>
              patch(b.id, { website: url }, 'Link aus Recherche übernommen')
            }
          >
            Übernehmen
          </button>
        )}
      </div>
    )
  }
  return (
    <section className="research">
      <h3 className="flex">
        <Sparkles />
        Bandrecherche
      </h3>
      {b.website && (
        <div className="researchLink">
          <SmartLink item={{ url: b.website, text: b.website }} />
          <button
            onClick={() => patch(b.id, { website: '' }, 'Website entfernt')}
          >
            Entfernen
          </button>
        </div>
      )}
      {found?.local.length ? (
        <details open={found.local.length <= 2}>
          <summary>Im Postfach · {found.local.length} Treffer</summary>
          {found.local.map((f) => {
            const t = threads.find((x) => x.id === f.thread)
            const m = t?.messages.find((x) => x.id === f.id)
            if (!t || !m) return null
            return (
              <div key={f.id} className="finding">
                <div className="flex">
                  <span className="grow">{m.subject}</span>
                  <SourceMail thread={t} source={m.id} />
                </div>
                <small>
                  {f.confirmed ? 'Name und Kontakt passen' : 'Zuordnung prüfen'}{' '}
                  · {new Date(m.stamp).toLocaleDateString('de-DE')}
                </small>
                {f.links.map((url) => (
                  <div key={url}>{link(url)}</div>
                ))}
                {facts(f)}
              </div>
            )
          })}
        </details>
      ) : found ? (
        <small>Keine passende Mail gefunden.</small>
      ) : null}
      {found?.web.map((f) => (
        <div className="finding" key={f.url}>
          <small>
            {b.researchApplied && f.url === b.website
              ? 'Profil ergänzt'
              : f.confirmed
                ? 'Bekannte Website'
                : 'Webfund · Zuordnung prüfen'}
          </small>
          {b.website === f.url ? (
            <SmartLink item={{ url: f.url, text: f.url }} />
          ) : (
            link(f.url)
          )}
          {facts(f)}
        </div>
      ))}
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
          <small>Keine belegten Webtreffer gefunden.</small>
        ) : null}
      </div>
      {configured && !busy && (
        <>
          <button className="btn" onClick={search}>
            <Globe />
            {found?.status === 'done'
              ? 'Erneut recherchieren'
              : 'Im Web recherchieren'}
          </button>
          <small>
            Bandname, Stadt und Website gehen an OpenAI. Es können API-Kosten
            entstehen.
          </small>
        </>
      )}
      {!configured && (
        <small>
          Für die Websuche hinterlege einen API-Key unter „KI & Routinen“.
        </small>
      )}
    </section>
  )
}

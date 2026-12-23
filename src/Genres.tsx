import { ClearSearch } from './shared'
import { useState } from 'react'
import { Popover } from '@mui/material'
import { Tags, Plus, Sparkles, X } from 'lucide-react'
import { type Band, useDB } from './data'
import { ask, genreList, matches, useAI } from './assistant'

export function Genres({ b, mail = false }: { b: Band; mail?: boolean }) {
  const [el, target] = useState<HTMLElement | null>(null)
  const [query, edit] = useState(''),
    [suggested, set] = useState<string[] | null>(null)
  const [pending, busy] = useState(false),
    [error, fail] = useState(false)
  const online = useAI((s) => s.online)
  const { artists, patch } = useDB()
  const key = mail ? 'mailTags' : 'bandTags'
  const current = b[key]
  const scope = mail ? 'E-Mail' : 'Band'
  const known = [
    ...new Set([
      ...artists.flatMap((x) => [...x.bandTags, ...x.mailTags]),
      ...genreList,
    ]),
  ]
  const has = (label: string) =>
    current.some((x) => x.toLowerCase() === label.toLowerCase())
  const available = (s: string) => !has(s)
  const hints = (suggested ?? matches(b)).filter(available)
  const transferable = b[mail ? 'bandTags' : 'mailTags'].filter(
    (t) =>
      available(t) && !hints.some((h) => h.toLowerCase() === t.toLowerCase()),
  )
  function add(label: string, source: string) {
    const text = label.trim()
    if (!text || has(text)) return
    const tag =
      known.find((x) => x.toLowerCase() === text.toLowerCase()) ?? text
    patch(
      b.id,
      { [key]: [...current, tag] },
      scope + ' · ' + tag + ' hinzugefügt (' + source + ')',
    )
    edit('')
  }
  async function analyze() {
    busy(true)
    fail(false)
    try {
      const res = await ask(
        'Welche Musikgenres lassen sich aus dieser Mail ableiten?',
        b,
        [],
        true,
      )
      set(res.genres)
    } catch {
      fail(true)
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <button
        className={'genres ' + (mail ? 'mailTags' : 'bandTags')}
        title={scope + '-Genres bearbeiten'}
        aria-label={scope + '-Genres bearbeiten'}
        onClick={(e) => target(e.currentTarget)}
      >
        <Tags />
        <span>
          {current.length
            ? current.join(' · ')
            : mail
              ? 'Genres'
              : 'Band-Genres'}
        </span>
        <Plus />
      </button>
      <Popover
        open={!!el}
        anchorEl={el}
        onClose={() => {
          target(null)
          edit('')
        }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{ paper: { className: 'tagEditor' } }}
      >
        <div className="flex between">
          <h3>{scope} · Genres</h3>
          <button
            className="icon windowClose"
            aria-label="Genres schließen"
            onClick={() => target(null)}
          >
            <X />
          </button>
        </div>
        <div className="pills">
          {current.map((t) => (
            <button
              key={t}
              title={t + ' entfernen'}
              onClick={() =>
                patch(
                  b.id,
                  { [key]: current.filter((s) => s !== t) },
                  scope + ' · ' + t + ' entfernt',
                )
              }
            >
              {t}
              <X />
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            add(query, 'manuell')
          }}
        >
          <input
            autoFocus
            aria-label="Genre eingeben"
            maxLength={36}
            placeholder="Genre suchen oder anlegen"
            value={query}
            onChange={(e) => edit(e.target.value)}
          />
          {query && <ClearSearch clear={() => edit('')} />}
          <button
            className="icon"
            disabled={!query.trim() || has(query.trim())}
            aria-label="Genre hinzufügen"
          >
            <Plus />
          </button>
        </form>
        {query ? (
          <div className="pills">
            {known
              .filter(available)
              .filter((t) => t.toLowerCase().includes(query.toLowerCase()))
              .map((t) => (
                <button key={t} onClick={() => add(t, 'manuell')}>
                  {t}
                  <Plus />
                </button>
              ))}
          </div>
        ) : (
          <>
            <small>{suggested ? 'KI-Vorschläge' : 'Im Mailtext erkannt'}</small>
            <div className="pills">
              {hints.map((t) => (
                <button
                  className="hintTag"
                  key={t}
                  onClick={() =>
                    add(t, suggested ? 'KI-Vorschlag' : 'Mailtext')
                  }
                >
                  {t}
                  <Plus />
                </button>
              ))}
              {!hints.length && <span>Keine neuen Genres gefunden</span>}
            </div>
            {online && (
              <>
                <button className="btn" onClick={analyze} disabled={pending}>
                  <Sparkles />
                  {pending ? 'Analysiere …' : 'Mit KI aus Mail erkennen'}
                </button>
                <p>
                  {error
                    ? 'Analyse fehlgeschlagen. Prüfe den API-Zugang.'
                    : 'Sendet Bandname, Betreff und Mailtext an OpenAI.'}
                </p>
              </>
            )}
            {transferable.length > 0 && (
              <>
                <small>
                  {mail
                    ? 'Von der Band übernehmen'
                    : 'Aus der E-Mail übernehmen'}
                </small>
                <div className="pills">
                  {transferable.map((t) => (
                    <button key={t} onClick={() => add(t, 'manuell')}>
                      {t}
                      <Plus />
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </Popover>
    </>
  )
}

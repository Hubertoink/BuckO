import { create } from 'zustand'
import { live } from './mode'
import { bands, kinds, pretty, states, useDB, type Band } from './data'
export type Evidence = {
  label: string
  quote: string
  type: 'external' | 'venue' | 'quotedHistory' | 'artist' | 'calendar'
  date?: string
  thread?: number
  message?: number
}
export type Answer = {
  senders?: string[]
  checked?: boolean
  suggestionDate?: string
  publications?: { label: string; url: string }[]
  checkDate?: string
  draft?: boolean
  text: string
  genres: string[]
  sources?: Evidence[]
  scanned?: number
  excerpts?: boolean
  partial?: boolean
  inspected?: number
  total?: number
}
export type Turn = { question: string; answer: Answer }
type Config = {
  online: boolean
  demo: boolean
  enableDemo: (value: boolean) => void
}
export const useAI = create<Config>((set) => ({
  online: false,
  demo: sessionStorage.getItem('bucko.demo') === 'on',
  enableDemo(demo) {
    sessionStorage.setItem('bucko.demo', demo ? 'on' : 'off')
    set({ demo })
  },
}))
if (!live && location.protocol !== 'file:') {
  fetch('/api/assistant/status', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.configured === true) useAI.setState({ online: true })
    })
    .catch(() => {})
}
export const genreList = Array.from(
  new Set([
    ...bands.flatMap((x) => x.bandTags),
    'New Wave',
    'Darkwave',
    'Indie',
    'Techno',
    'Metal',
    'Hardcore',
    'Psychedelic Rock',
    'Jazz',
    'Soul',
    'Funk',
    'Hip-Hop',
    'Rap',
    'Alternative Rock',
    'Pop',
    'Rock',
    'Synthpop',
    'Electro',
    'Post-Rock',
    'House',
    'Reggae',
  ]),
)
export function matches(b: Band) {
  const source = (b.subject + ' ' + b.body).toLowerCase().replace(/[-–—]/g, ' ')
  const labels = genreList.filter((g) =>
    (' ' + source + ' ').match(
      new RegExp(
        '(?:^|[^a-z])' + g.toLowerCase().replaceAll('-', ' ') + '(?=[^a-z]|$)',
      ),
    ),
  )
  return labels.filter(
    (g) =>
      !labels.some(
        (x) =>
          x !== g &&
          x
            .toLowerCase()
            .replaceAll('-', ' ')
            .split(' ')
            .includes(g.toLowerCase()),
      ),
  )
}
export async function ask(
  question: string,
  b: Band | undefined,
  history: Turn[],
  genreOnly = false,
): Promise<Answer> {
  const { events, artists } = useDB.getState()
  const dates = events
    .filter((s) => !b || s.band === b.id)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => {
      const also = events.filter(
        (o) => o.band !== s.band && o.date === s.date && o.kind > 0,
      )
      return [
        pretty(s.date),
        s.time + ' Uhr',
        artists[s.band].name,
        s.role,
        kinds[s.kind],
        ...also.map((o) => kinds[o.kind] + ' für ' + artists[o.band].name),
      ].join(' · ')
    })
  const { online, demo } = useAI.getState()
  if (online) {
    const context = b
      ? {
          band: b.name,
          subject: b.subject,
          body: b.body,
          ...(genreOnly
            ? {}
            : {
                genres: b.bandTags,
                mailGenres: b.mailTags,
                status: states[b.status],
                dates,
              }),
        }
      : { dates }
    const res = await fetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        genreOnly,
        context,
        history: history.slice(-4),
      }),
      signal: AbortSignal.timeout(35000),
    })
    if (!res.ok) throw new Error('KI-Anfrage fehlgeschlagen')
    return res.json()
  }
  if (genreOnly && b) return { genres: matches(b), text: '' }
  if (!demo) throw new Error('Keine Verbindung')
  const genres = b ? matches(b) : []
  if (
    /entwurf|antwortvorschlag|(?:schreib|verfass|formulier).*(?:antwort|mail|nachricht)/i.test(
      question,
    )
  )
    return {
      draft: true,
      text:
        'Hallo' +
        (b ? ' ' + b.name : '') +
        ',\n\nvielen Dank für eure Nachricht! [Deine Antwort hier ergänzen]\n\nViele Grüße',
      genres: [],
    }
  if (/genre|richtung|stil|sound/i.test(question))
    return {
      text: genres.length
        ? 'Im Mailtext gefunden: ' + genres.join(', ') + '.'
        : 'In der Mail ist kein bekanntes Genre genannt.',
      genres,
    }
  if (!b || /termin|datum|option|wann|frei|slot|kalender/i.test(question))
    return {
      text: dates.join('\n\n') || 'Keine Kalendereinträge vorhanden.',
      genres: [],
    }
  if (/spam/i.test(question))
    return {
      text: /bitcoin|lottery|jackpot/i.test(b.body)
        ? 'Spamverdacht'
        : 'Keine eindeutigen Spam-Merkmale erkannt.',
      genres: [],
    }
  return {
    text:
      b.name +
      ' · ' +
      states[b.status] +
      '\n\n' +
      b.body.split('\n')[2] +
      '\n\n' +
      dates.join('\n'),
    genres: [],
  }
}

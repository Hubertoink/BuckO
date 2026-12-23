import { day } from './mailbox.mjs'
import { dateIn, mentions } from './event-pages.mjs'

// A reel and the same post shared via /p/ have one case-sensitive shortcode.
export function postKey(channel, url) {
  const u = new URL(url)
  const path = u.pathname.replace(/\/$/, '')
  if (channel === 'instagram') return path.replace(/^\/(?:reel|p)\//, '/')
  if (channel === 'facebook') return path
  return url
}

export function searchTerms(night, settings, publicTitle = '') {
  const { date, bands, missing } = night
  const when = new Date(date + 'T12:00Z').toLocaleDateString('de-DE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const details = [settings.series, settings.venue, publicTitle]
    .filter(Boolean)
    .join(' ')
  return missing.flatMap((ch) => {
    const profile = new URL(settings[ch])
    const site = profile.hostname.replace(/^www\./, '')
    const handle = ch === 'website' ? '' : profile.pathname.split('/')[1]
    return [
      ['site:' + site, handle, ...bands.map((b) => '"' + b + '"'), details]
        .filter(Boolean)
        .join(' '),
      [ch, when, details, ...bands].filter(Boolean).join(' '),
    ]
  })
}

// Count every confirmed date, including nights outside the current search
// window and shows which already have their marketing links.
export function uniqueLineup(state, night) {
  const names = new Set(night.bands.map((b) => b.toLowerCase()))
  if (!state || names.size < 2) return false
  const dates = new Map()
  for (const e of state.events) {
    const name = state.artists[e.band]?.name?.toLowerCase()
    if (e.kind !== 2 || !names.has(name)) continue
    if (!dates.has(e.date)) dates.set(e.date, new Set())
    dates.get(e.date).add(name)
  }
  const found = [...dates].filter(([, s]) => s.size === names.size)
  return found.length === 1 && found[0][0] === night.date
}
const calendarDate =
  /\b(?:\d{4}-\d\d-\d\d|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\.?\s+(?:januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember)\s+\d{4})\b/i
export function evaluatePost(row, night, state) {
  const { date, bands } = night
  const { channel, quote, posted, eventDate } = row
  if (typeof quote !== 'string' || quote.length > 1200 || !quote.trim()) return
  if (eventDate && eventDate !== date) return
  const all = bands.every((b) => mentions(quote, b))
  const dated = dateIn(quote, date)
  if (!dated && calendarDate.test(quote)) return
  if (!all && !dated) return
  if (!all && !bands.some((b) => mentions(quote, b))) return
  if (channel === 'website') return dated && all ? { certain: true } : undefined
  if (!all)
    return {
      reason: 'Termin und Profil passen, aber das Line-up ist unvollständig.',
    }
  if (dated) return { certain: true }
  if (!uniqueLineup(state, night))
    return {
      reason:
        'Profil und Bands passen. Der Konzertabend ist ohne Datum nicht eindeutig.',
    }
  // Publication date is supporting evidence only, never the date of the gig.
  const age = (Date.parse(date) - Date.parse(posted)) / 86400000
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(posted) &&
    posted <= day() &&
    Number.isFinite(age) &&
    new Date(posted).toISOString().slice(0, 10) === posted &&
    age >= 0 &&
    age <= 120 &&
    !/\b\d{1,2}[./]\d{1,2}\b|\b(?:januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember)\b/i.test(
      quote,
    )
  )
    return { certain: true, undated: true }
  return {
    reason:
      'Profil und Bands passen. Das Konzertdatum lässt sich nicht sicher belegen.',
  }
}

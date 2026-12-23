import type { Band, Slot } from './data'
import type { Thread } from './Correspondence'

const normalize = (s: string) => s.trim().toLowerCase()
const words = (s: string) =>
  normalize(s)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

export function eventThreads(
  slots: Slot[],
  artists: Band[],
  events: Slot[],
  threads: Thread[],
) {
  const date = slots[0]?.date
  if (!date) return []
  const active = artists.filter((b) => !b.deleted)
  const acts = slots.map((slot) => {
    const band = artists[slot.band]
    const profile = active.filter((b) => b.group === band.group)
    const others = active.filter((b) => b.group !== band.group)
    const addresses = new Set(
      profile.map((b) => normalize(b.email)).filter(Boolean),
    )
    for (const b of others) addresses.delete(normalize(b.email))
    const name = words(band.name)
    const uniqueName = name && !others.some((b) => words(b.name) === name)
    const reviews = new Map(
      band.researchDecisions?.map((r) => [r.source, r.accepted]),
    )
    return { band, profile, addresses, name: uniqueName ? name : '', reviews }
  })
  // Threads can be merged after a booking is created. Keep the original message IDs usable.
  const linked = new Map<number, Slot[]>()
  for (const event of events) {
    for (const id of [event.sourceMail, event.sourceThread]) {
      if (!id) continue
      if (!linked.has(id)) linked.set(id, [])
      linked.get(id)!.push(event)
    }
  }
  const results: { thread: Thread; bands: string[]; direct: boolean }[] = []
  for (const thread of threads) {
    if (thread.trashed || !thread.messages.length) continue
    const ids = new Set([thread.id, ...thread.messages.map((m) => m.id)])
    const sources = [...new Set([...ids].flatMap((id) => linked.get(id) ?? []))]
    const hits = sources.filter((e) => slots.some((slot) => slot.id === e.id))
    if (sources.length && !hits.length) continue
    const when = thread.verdict?.date || thread.hint?.date
    const dates = when ? [when] : (thread.mailDates ?? [])
    if (!hits.length && dates.length && !dates.includes(date)) continue
    const labels = new Set(hits.map((e) => artists[e.band].name))
    for (const { band, profile, addresses, name, reviews } of acts) {
      const matches = thread.messages.some((m) => {
        const accepted = reviews.get('mail:' + m.id)
        if (accepted !== undefined) return accepted
        // A linked thread can mention a second act playing that same night.
        if (hits.length)
          return (
            name.length >= 5 &&
            (' ' + words(m.subject + ' ' + (m.preview ?? '')) + ' ').includes(
              ' ' + name + ' ',
            )
          )
        if (
          profile.some(
            (b) =>
              (b.receivedId && b.receivedId === m.inbound) ||
              b.sourceThread === m.id,
          )
        )
          return true
        const parties = m.sent
          ? [
              m.to,
              ...(m.toList ?? []),
              ...(m.ccList ?? []),
              ...(m.otherRecipients ?? []),
            ]
          : [m.email]
        if (parties.some((addr) => addr && addresses.has(normalize(addr))))
          return true
        if (
          name &&
          name.length >= 5 &&
          (' ' + words(m.subject) + ' ').includes(' ' + name + ' ')
        )
          return true
        return (
          thread.hint?.source === m.id &&
          ((name && words(thread.hint.band) === name) ||
            addresses.has(normalize(thread.hint.email)))
        )
      })
      if (matches) labels.add(band.name)
    }
    if (labels.size)
      results.push({
        thread,
        bands: [...labels],
        direct: !!hits.length || (dates.length === 1 && dates[0] === date),
      })
  }
  return results.sort((a, b) =>
    b.thread.messages
      .at(-1)!
      .stamp.localeCompare(a.thread.messages.at(-1)!.stamp),
  )
}

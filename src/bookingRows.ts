import type { Band, Slot } from './data'

export const orders = {
  next: 'Nächste zuerst',
  asc: 'Auftritt aufsteigend',
  desc: 'Auftritt absteigend',
  name: 'Band A–Z',
}
export type Order = keyof typeof orders
export function bookingRows(
  bands: Band[],
  events: Slot[],
  today: string,
  period: string,
  order: Order,
) {
  const byBand = new Map<number, Slot[]>()
  for (const slot of events) {
    if (!byBand.has(slot.band)) byBand.set(slot.band, [])
    byBand.get(slot.band)!.push(slot)
  }
  type Row = { band: Band; slot?: Slot }
  const rows: Row[] = []
  for (const band of bands) {
    const slots = byBand.get(band.id)
    if (!slots && (period === 'all' || period === 'none')) rows.push({ band })
    for (const slot of slots ?? []) {
      if (
        period === 'all' ||
        (period === 'future' && slot.date >= today) ||
        (period === 'past' && slot.date < today) ||
        slot.date.slice(0, 4) === period
      )
        rows.push({ band, slot })
    }
  }
  const names = new Intl.Collator('de', { numeric: true, sensitivity: 'base' })
  return rows.sort((a, b) => {
    const name = names.compare(a.band.name, b.band.name)
    if (order === 'name' && name) return name
    const x = a.slot,
      y = b.slot
    if (!x || !y) return Number(!x) - Number(!y) || name
    const past = x.date < today
    const otherPast = y.date < today
    if (order === 'next' && past !== otherPast) return past ? 1 : -1
    const direction = order === 'desc' || (order === 'next' && past) ? -1 : 1
    return (
      direction *
        (x.date.localeCompare(y.date) || x.time.localeCompare(y.time)) || name
    )
  })
}

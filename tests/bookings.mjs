import assert from 'node:assert/strict'
import { bookingRows } from '../src/bookingRows.ts'
import { eventThreads } from '../src/eventThreads.ts'

const bands = ['North Sea', 'South Lake', 'Backline', 'In Transit'].map(
  (name, id) => ({
    id,
    group: id,
    name,
    email: id < 2 ? id + '@example.org' : 'agent@example.org',
  }),
)
const today = '2027-01-09'
const dates = [
  { id: 'late', band: 0, date: today, time: '21:00', sourceThread: 10 },
  { id: 'early', band: 1, date: today, time: '20:00' },
  { id: 'future', band: 0, date: '2028-04-04', time: '19:30', sourceMail: 15 },
  { id: 'old', band: 2, date: '2025-03-01', time: '21:00' },
  { id: 'recent', band: 2, date: '2026-10-10', time: '21:00' },
]
const rows = (period = 'all', order = 'next') =>
  bookingRows(bands, dates, today, period, order).map(
    (r) => r.slot?.id || r.band.name,
  )
assert.deepEqual(rows(), [
  'early',
  'late',
  'future',
  'recent',
  'old',
  'In Transit',
])
assert.deepEqual(rows('all', 'asc'), [
  'old',
  'recent',
  'early',
  'late',
  'future',
  'In Transit',
])
assert.deepEqual(rows('all', 'desc'), [
  'future',
  'late',
  'early',
  'recent',
  'old',
  'In Transit',
])
assert.deepEqual(rows('future'), ['early', 'late', 'future'])
assert.deepEqual(rows('past'), ['recent', 'old'])
assert.deepEqual(rows('none'), ['In Transit'])
assert.deepEqual(rows('2027'), ['early', 'late'])
assert.deepEqual(rows('2027', 'name'), ['late', 'early'])
assert.deepEqual(rows('2028'), ['future'])

const thread = (id, message = {}, info = {}) => ({
  id,
  messages: [
    {
      id,
      email: bands[0].email,
      subject: 'Gig',
      stamp: new Date(id * 1000).toISOString(),
      ...message,
    },
  ],
  ...info,
})
const threads = [
  thread(
    10,
    { preview: 'North Sea + South Lake', email: 'other@example.org' },
    { id: 1 },
  ),
  thread(
    11,
    { sent: true, to: 'staff@example.org', ccList: ['1@EXAMPLE.ORG'] },
    { verdict: { date: today } },
  ),
  thread(12, {}, { mailDates: [today, '2028-04-04'] }),
  thread(13, {}, { trashed: true }),
  thread(14, {}, { hint: { date: '2028-04-04' } }),
  thread(15, {}, { mailDates: [today] }),
  thread(16, { subject: 'North Sea_South Lake', email: 'files@example.org' }),
  thread(17, { email: 'agent@example.org' }),
  thread(18, {}, { mailDates: [today] }),
  thread(
    19,
    { email: 'agent@example.org' },
    {
      hint: {
        date: today,
        source: 19,
        email: 'agent@example.org',
        band: 'Backline',
      },
    },
  ),
]
const night = eventThreads(dates.slice(0, 2), bands, dates, threads)
assert.deepEqual(
  night.map((x) => [x.thread.id, x.bands.join('/'), x.direct]),
  [
    [18, 'North Sea', true],
    [16, 'North Sea/South Lake', false],
    [12, 'North Sea', false],
    [11, 'South Lake', true],
    [1, 'North Sea/South Lake', true],
  ],
)
assert.deepEqual(
  eventThreads([dates[2]], bands, dates, threads).map((x) => x.thread.id),
  [16, 15, 14, 12],
)
assert.deepEqual(eventThreads([dates[3]], bands, dates, threads), [])
const agency = { ...dates[3], date: today }
assert.deepEqual(
  eventThreads([agency], bands, dates, threads).map((x) => x.thread.id),
  [19],
)
bands[0].researchDecisions = [
  { source: 'mail:18', accepted: false },
  { source: 'mail:17', accepted: true },
]
assert.deepEqual(
  eventThreads([dates[0]], bands, dates, threads.slice(7, 9)).map(
    (x) => x.thread.id,
  ),
  [17],
)
console.log(
  'Booking periods, repeat acts, date order and evening conversations OK',
)

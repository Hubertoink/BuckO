import { strict as assert } from 'node:assert'
import { scanInbox, relevance } from '../server/mailbox.mjs'
import { decode, local } from '../server/organize.mjs'
const now = new Date('2026-12-22T12:00Z')
const old = { received: '2026-10-12T12:00Z', subject: 'Booking' }
for (const [body, expected] of [
  ['Show 22.10.2026', false],
  ['Show 22.01.2027', true],
  ['Show 22. März 2027', true],
  ['Gig April 10, 2027', true],
  ['No date', false],
  ['2027-02-31', false],
]) {
  const mail = { ...old, body }
  const r = relevance(mail, local(mail), now)
  assert.equal(r.analyze, expected, body)
  assert.equal(r.history, !expected)
}
assert.deepEqual(
  relevance({ received: '2026-12-15T12:00Z' }, { dates: ['2026-10-01'] }, now),
  { analyze: true, history: true },
)
assert.deepEqual(
  relevance({ received: '2026-11-22T12:00Z' }, { dates: [] }, now),
  { analyze: true, history: false },
)
const ids = Array.from({ length: 282 }, (_, i) => i + 1).filter(
  (id) => id % 7 !== 0,
)
let state = { validity: '123', uid: 282 }
const seen = new Set()
let interrupted = true
const mailbox = {
  mailboxOpen: async (folder, opts) => {
    assert.equal(folder, 'INBOX')
    assert.ok(opts.readOnly)
    return { uidValidity: 123n, uidNext: ids.at(-1) + 1, exists: ids.length }
  },
  search: async () => ids,
  fetchAll: async (list) =>
    list
      .split(',')
      .map((id) => ({ uid: +id, size: 100, flags: new Set(['\\Seen']) })),
  fetchOne: async (uid) => ({
    source: Buffer.from(
      'From: A <a@example.org>\r\nMessage-ID: <' + uid + '@test>\r\n\r\nHello',
    ),
  }),
}
const scan = () =>
  scanInbox(
    mailbox,
    state,
    decode,
    async (m, v, id, back) => {
      assert.equal(v, '123')
      assert.equal(m.seen, true)
      if (seen.size === 63 && interrupted) {
        interrupted = false
        throw Error('Pause')
      }
      assert.equal(back, id <= 282)
      seen.add(id)
    },
    (s) => {
      state = s
    },
  )
await assert.rejects(scan, /Pause/)
assert.equal(state.remaining, ids.length - 50)
ids.push(300, 301)
await scan()
assert.equal(seen.size, ids.length)
assert.equal(state.remaining, 0)
assert.equal(state.uid, 301)
assert.equal(state.before, 0)
await scan()
assert.equal(seen.size, ids.length)
console.log(
  'Full migration, resume after disconnect, UID gaps, new mail and 30-day rule OK',
  seen.size,
)

import assert from 'node:assert/strict'
import { workspaceChat } from '../server/workspace-chat.mjs'
import {
  senderProposal,
  moveOriginals,
  readFilters,
} from '../server/sender-rules.mjs'
import { matchesFilter, validFilter } from '../server/mail-filter.ts'
import { decode } from '../server/organize.mjs'

const email = 'reminders@facebookmail.com'
const [migrated] = readFilters({ [email]: true })
assert(validFilter(migrated))
assert.equal(migrated.folder, 4)
assert(migrated.imap && matchesFilter(migrated, { email }))
assert(!matchesFilter(migrated, { email: 'registration@facebookmail.com' }))
assert(!matchesFilter(migrated, { email, sent: true }))
assert(!matchesFilter(migrated, { email }, email))
const combined = {
  ...migrated,
  folder: 3,
  imap: false,
  conditions: [
    { field: 'domain', op: 'equals', value: '@agentur.de' },
    { field: 'subject', op: 'contains', value: 'Booking' },
  ],
}
const mail = { email: 'team@agentur.de', subject: 'New BOOKING application' }
assert(validFilter(combined) && matchesFilter(combined, mail))
assert(!matchesFilter(combined, { ...mail, email: 'team@otheragentur.de' }))
assert(
  matchesFilter(
    { ...combined, mode: 'any' },
    { ...mail, email: 'team@otheragentur.de' },
  ),
)
assert(!validFilter({ ...combined, imap: true }))
assert(!validFilter({ ...combined, conditions: [] }))
assert(
  !validFilter({
    ...combined,
    conditions: [{ field: 'subject', op: 'excludes', value: 'info' }],
  }),
)
assert(
  !validFilter({
    ...combined,
    conditions: [{ field: 'subject', op: 'contains', value: '  ' }],
  }),
)
const threads = [
  {
    id: 1,
    group: [
      {
        id: 7,
        inbound: 5,
        sender: 'Facebook',
        email,
        runs: [{ text: 'Zusage bei WIZM' }],
      },
      {
        id: 8,
        sent: true,
        sender: 'Facebook',
        email: 'sent@example.org',
        runs: [],
      },
    ],
  },
]
const state = {
  artists: ['Nova', 'Duo', 'Other'].map((name) => ({ name })),
  events: [
    { band: 0, kind: 2, date: '2027-12-11', sourceMail: 7, role: 'Headliner' },
    { band: 1, kind: 2, date: '2027-12-11', role: 'Co-Headliner' },
    { band: 2, kind: 2, date: '2027-12-18' },
    { band: 2, kind: 2, date: '2026-12-11', sourceMail: 7 },
    { band: 2, kind: 1, date: '2027-12-11' },
  ],
}
for (const question of [
  'Welche Bands spielen Dezember 2027 bei WIZM?',
  'Wer spielt bei Wism im Dezember 2027?',
  'Welche Bands sind im Dezember 2027 bei WIZM bestätigt?',
]) {
  const result = await workspaceChat({
    question,
    threads,
    state,
    request: () => assert.fail(),
  })
  assert.deepEqual(
    result.sources.map((s) => s.label),
    question.includes('bestätigt') ? ['Nova', 'Duo'] : ['Nova', 'Duo', 'Other'],
  )
  assert(result.sources.every((s) => s.date === '2027-12-11'))
  assert.match(result.text, /Co-Headliner · Bestätigt/)
  if (!question.includes('bestätigt')) assert.match(result.text, /Option/)
}
const query =
  'Kannst du alle Mails von Facebook (Benachrichtigungen) bitte in den Papierkorb verschieben'
assert.deepEqual(senderProposal(query, threads).senders, [email])
assert.match(
  senderProposal(query, [], undefined, { [email]: true }).text,
  /bereits aktiv/,
)
assert.deepEqual(senderProposal(query, threads, 2).senders, [])
assert.equal(
  senderProposal(
    'Schreib einen Entwurf zum Thema Papierkorb verschieben',
    threads,
  ),
  undefined,
)

const headers = Buffer.from(
  'From: Facebook <' + email + '>\r\nMessage-ID: <a@example.org>\r\n\r\n',
)
const row = {
  id: 7,
  validity: '23',
  uid: '45',
  email,
  fingerprint: (await decode(headers)).key,
}
const moved = []
const client = {
  capabilities: new Set(['MOVE']),
  list: async () => [{ path: 'Trash', specialUse: '\\Trash' }],
  mailboxOpen: async (folder, opts) => {
    assert.equal(folder, 'INBOX')
    assert.equal(opts.readOnly, false)
    return { uidValidity: 23n }
  },
  fetchAll: async () => [{ uid: 45, headers }],
  messageMove: async (...args) => {
    moved.push(args)
    return true
  },
}
for (const override of [
  { email: 'other@example.org' },
  { validity: '22' },
  { fingerprint: 'wrong' },
])
  assert.deepEqual(await moveOriginals(client, [{ ...row, ...override }]), [])
assert.deepEqual(await moveOriginals(client, [row]), [7])
client.capabilities.clear()
await assert.rejects(moveOriginals(client, [row]), /MOVE/)
assert.deepEqual(moved, [['45', 'Trash', { uid: true }]])
console.log('Lineup, sender proposals and IMAP safeguards OK')

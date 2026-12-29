import assert from 'node:assert/strict'
import {
  inspect,
  collectSources,
  withSuggestedKits,
} from '../server/profile-checks.mjs'
import { applications } from '../server/press.mjs'
import { analyze } from '../server/organize.mjs'
import { calendarHint, judge } from '../server/conversations.mjs'
import { workspaceChat } from '../server/workspace-chat.mjs'
import { artistLinkFilter } from '../server/media.mjs'
import {
  dateEvidence,
  eligibleThreads,
  workspaceTools,
  completed,
} from '../server/booking-ai.mjs'
globalThis.fetch = async () => {
  throw Error('Network disabled')
}
const b = {
  id: 1,
  group: 1,
  name: 'Nova',
  email: 'nova@example.org',
  receivedId: 123,
  bandTags: [],
  note: 'PRIVATE_NOTE',
}
const c = { model: 'mock', key: 'mock', assistance: { sites: true } }
const message = (data) =>
  Response.json({
    status: 'completed',
    output: [
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify(data) }],
      },
    ],
  })
const call = (name, args) =>
  Response.json({
    status: 'completed',
    output: [
      {
        type: 'function_call',
        name,
        call_id: 'test-' + name,
        arguments: JSON.stringify(args),
      },
    ],
  })
const share = 'https://drive.google.com/drive/folders/SyntheticFolder12345'
const root = 'https://nova.example.org/'
const epk = root + 'media'
const video = 'https://youtu.be/NovaLive'
const thread = {
  group: [
    {
      id: 1,
      inbound: 123,
      subject: 'Nova',
      email: b.email,
      stamp: '2018-01-01T00:00:00Z',
      runs: [
        {
          text: 'Wir sind Nova aus Essen. Unser EPK kommt bald. Fotos des Gasts: ',
        },
        { text: 'Fotos', url: share },
        { text: '\nUnsere Seite: ' },
        { text: 'Nova', url: root },
        { text: '\nLive: ' },
        { text: 'Video', url: video },
      ],
    },
  ],
}
const m = thread.group[0]
const filter = artistLinkFilter(
  [{ sent: true, runs: [{ text: 'Clip', url: video }] }],
  'club@example.net',
)
m.artistCandidates = filter(m.runs, b.email, b.name, true)
assert(m.artistCandidates.some((l) => l.url === video))
const sources = collectSources(b, [thread], [], 'mail')
assert.equal(eligibleThreads([thread], {}).length, 0)
assert.equal(eligibleThreads([thread], { fullHistory: true }).length, 1)
let n = 0
const guess = {
  text: 'Nova spielt Rock.',
  quotes: ['Nova spielt Rock.'],
  genres: ['Rock'],
  city: 'Bonn',
  cityProof: 'unbelegt',
  lineup: '',
  question: '',
  links: [],
}
const result = await inspect(
  b,
  sources,
  c,
  async (_, opts) => {
    const p = JSON.parse(opts.body)
    assert(!opts.body.includes('SyntheticFolder'))
    assert(!opts.body.includes('PRIVATE_NOTE'))
    assert.equal(p.store, false)
    assert(p.tools.every((t) => t.strict === true))
    if (++n === 1) return call('read_website', { index: 0 })
    const doc = JSON.parse(p.input.at(-1).output)
    if (n === 2) {
      assert.equal(doc.links[0].label, 'Unser Pressematerial')
      return call('read_presskit', { index: doc.links[0].index })
    }
    assert.equal(doc.links[0].url, 'https://www.youtube.com/watch?v=Clip')
    assert.equal(
      doc.links[1].index,
      0,
      'Repeated homepage retains its original index',
    )
    assert.equal(doc.links[2].provider, 'Google Drive')
    assert(p.tools.some((t) => t.name === 'update_artist'))
    return call('update_artist', {
      ...guess,
      links: [
        'profile',
        'video',
        'foreign',
        'presskit',
        'video',
        'presskit',
      ].map((kind, index) => ({ kind, index, title: '' })),
    })
  },
  {
    read: async (url) => {
      assert([root, epk].includes(url))
      return {
        url,
        bytes: Buffer.from(
          url === root
            ? '<a href="/media">Unser Pressematerial</a>'
            : '<p>Nova spielt Rock.</p><iframe src="https://www.youtube.com/embed/Clip"></iframe><a href="/">Start</a><a href="' +
                share.replace('12345', '67890') +
                '">Download EPK</a>',
        ),
      }
    },
  },
)
assert.equal(n, 3)
// A public EPK can be a PDF behind a regular page URL, without a .pdf suffix.
const pdfStream = 'BT /F1 14 Tf 50 700 Td (Nova spielt Rock.) Tj ET'
const webPdf = Buffer.from(`%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Count 1 /Kids [3 0 R] >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 612 792] /Contents 5 0 R >> endobj
4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
5 0 obj << /Length ${pdfStream.length} >>
stream
${pdfStream}
endstream
endobj
trailer << /Size 6 /Root 1 0 R >>
%%EOF`)
const webResult = await inspect(
  b,
  sources,
  c,
  async (_, opts) => {
    const p = JSON.parse(opts.body)
    assert(!p.tools.some((t) => t.name === 'inspect_attachment'))
    if (typeof p.input === 'string') return call('read_presskit', { index: 0 })
    assert.equal(JSON.parse(p.input.at(-1).output).text, 'Nova spielt Rock.')
    return message(guess)
  },
  { read: async (url) => ({ url, bytes: webPdf, mime: 'application/pdf' }) },
)
assert.equal(webResult.summary, 'Nova spielt Rock.')
assert.deepEqual(webResult.pages, [root])
const broken = await inspect(
  b,
  sources,
  c,
  async (_, opts) => {
    const p = JSON.parse(opts.body)
    if (typeof p.input === 'string') return call('read_presskit', { index: 0 })
    assert.equal(JSON.parse(p.input.at(-1).output).index, 0)
    return message({
      ...guess,
      links: [{ index: 0, kind: 'presskit', title: '' }],
    })
  },
  {
    read: async () => {
      throw Object.assign(Error(), { statusCode: 404 })
    },
  },
)
assert(broken.excluded.includes(root))
assert(!broken.links.some((x) => x.url === root))
assert.equal(result.summary, 'Nova spielt Rock.')
assert.equal(result.city, '')
assert.equal(result.links.filter((l) => l.video && l.confirmed).length, 2)
assert.equal(result.links.find((l) => l.url === epk).kit, true)
const merged = withSuggestedKits(
  applications(b, [thread]),
  [thread],
  [result],
  b,
)
const folders = merged.flatMap((x) =>
  x.material.filter((y) => y.url.includes('drive.google')),
)
assert.equal(folders.length, 1)
assert.equal(folders[0].url, share.replace('12345', '67890'))
assert(folders[0].suggestion)
const rejected = {
  researchDecisions: [
    { source: 'kit:' + folders[0].suggestion, accepted: false },
  ],
}
// Declining the folder must not hide the separate public EPK on the website.
const afterDecline = withSuggestedKits([], [thread], [result], rejected)
assert.deepEqual(afterDecline.flatMap(a=>a.material), [{ label:'EPK',url:epk,web:true }])
assert.equal(withSuggestedKits([], [thread], [result], {
  researchDecisions:[...rejected.researchDecisions,{source:'web:'+epk,accepted:false}]
}).length,0)
await inspect(b, sources, { ...c, assistance: {} }, async (_, opts) => {
  assert.equal(JSON.parse(opts.body).tools, undefined)
  return message(guess)
})
const fake = {
  status: 'external',
  date: '2030-07-12',
  external: { id: 1, quote: 'Wir sind Nova' },
  dateProof: { id: 1, quote: 'Wir sind Nova' },
}
const v = await judge('x', 'mock', [m], async () => message(fake))
assert.equal(v.status, 'open')
assert.equal(calendarHint([m], fake), undefined)
assert(dateEvidence('2027-12-11', '11.12.2027'))
assert(!dateEvidence('2027-12-11', '11.12.2026.', 'Bewerbung 2027'))
assert(!dateEvidence('2027-12-11', '11.12.2026'))
const offer = {
  id: 5,
  sent: true,
  stamp: '2026-12-22',
  subject: 'Konzert',
  runs: [{ text: 'Könnt ihr am 11.12.2027 mit Echo spielen?' }],
}
const acceptance = {
  ...m,
  stamp: '2026-12-29',
  runs: [{ text: 'Gerne dabei!' }],
}
const group = [offer, acceptance]
const tools = workspaceTools(
  [b],
  [{ band: 0, date: '2027-12-11', kind: 2 }],
  [{ group }],
  new Set([1]),
)
const valid = await judge(
  'x',
  'mock',
  group,
  async (_, opts) => {
    const data = JSON.parse(opts.body)
    if (typeof data.input === 'string')
      return call('get_calendar', { date: '2027-12-11' })
    assert.match(data.input.at(-1).output, /Bestätigt/)
    return message({
      ...fake,
      external: { id: 1, quote: 'Gerne dabei!' },
      dateProof: { id: 5, quote: '11.12.2027' },
      date: '2027-12-11',
      role: 'Support',
    })
  },
  '',
  [],
  [],
  tools,
)
assert.equal(calendarHint(group, valid, new Date('2026-12-29')).role, 'Support')
const a = await analyze(
  'x',
  { body: 'Einladung ' + share, subject: 'Bewerbung' },
  '',
  async (_, opts) => {
    assert(!opts.body.includes('SyntheticFolder'))
    return message({
      type: 'cancellation',
      evidence: 'unbelegt',
      dates: ['2030-07-12'],
      band: '',
      city: '',
      cityProof: '',
      genres: [],
      confidence: 1,
      support: false,
      intent: 'unsupported',
    })
  },
)
assert.equal(a.type, 'reply')
assert.deepEqual(a.dates, [])
assert.throws(() => completed({ status: 'incomplete', output: [] }))
const answer = await workspaceChat({
  question: 'Woher kommt Nova?',
  threads: [],
  state: { artists: [b], events: [] },
  c,
  request: async (_, opts) => {
    assert(!opts.body.includes('PRIVATE_NOTE'))
    return message(
      JSON.parse(opts.body).text.format.name === 'workspace_search'
        ? {
            intent: 'question',
            mail: false,
            artists: true,
            calendar: false,
            terms: ['Nova'],
            from: '',
            until: '',
          }
        : { answer: 'Kassel', findings: [] },
    )
  },
})
assert(!answer.text.includes('Kassel'))
console.log(
  'Booking AI OK: source scope, multi-step EPK, consent, attribution, evidence, dates, privacy',
)

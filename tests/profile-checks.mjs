import assert from 'node:assert/strict'
import {
  readText,
  artistLinkFilter,
  originalApplication,
} from '../server/media.mjs'
import {
  collectSources,
  inspect,
  profileChecks,
} from '../server/profile-checks.mjs'

const b = {
  id: 1,
  group: 1,
  name: 'Lunavo',
  email: 'kontakt@lunavo.example',
  receivedId: 144,
  press: { text: 'Eigener Text' },
}
const m = {
  id: 232,
  email: b.email,
  subject: 'Bewerbung für Lunavo',
  inbound: 144,
  refs: ['earlier'],
  runs: readText(
    '<blockquote>Hallo zusammen!<p>Lunavo aus Bremen spielt Rock mit Gitarre und Keyboard.</p><p>Sommerwind (live)</p><a href="https://instagram.com/reel/123/">Instagram</a><p>Song Slam</p><a href="https://instagram.com/reel/456/">Instagram</a><p>Weitere Videos auf Instagram @lunavo_official zu finden</p><a href="https://lunavo.example">Website</a></blockquote>',
  ),
}
const wrapper = [{ tag: 'blockquote', children: [{ tag: 'a' }] }]
const filter = artistLinkFilter(
  [
    {
      sent: true,
      email: 'venue@club.example',
      runs: [{ text: 'social', url: 'https://instagram.com/ourclub' }],
    },
  ],
  'venue@club.example',
)
assert.equal(filter(m.runs).length, 0)
assert.equal(
  originalApplication({ ...m, subject: 'Re: Anfrage' }, wrapper),
  m.runs,
)
assert.equal(
  originalApplication(m, [{ tag: 'blockquote', children: wrapper }]),
  m.runs,
)
assert.equal(
  originalApplication(
    { ...m, runs: [{ text: 'Hallo\nAm Samstag schrieb A:\n' }, ...m.runs] },
    wrapper,
  ).at(-2).quoted,
  true,
)
m.runs = originalApplication(m, wrapper)
m.links = filter(m.runs, m.email)
assert.equal(m.links.length, 4)
assert(m.links.some((r) => r.url.endsWith('/lunavo_official/')))
assert.equal(
  filter(
    readText(
      'Hallo! <a href="https://instagram.com/ourclub">Instagram</a><blockquote><a href="https://example.com/">Website</a></blockquote>',
    ),
  ).length,
  0,
)
assert.equal(
  filter(readText('Instagram @lunavo_official'), 'contact@gmail.com', 'Lunavo')
    .length,
  1,
)
assert.equal(
  filter(readText('Instagram @another_band'), b.email, b.name).length,
  0,
)
const threads = [
  { group: [m, { ...m, id: 99, sent: true }, { ...m, id: 98, trashed: true }] },
]
const files = [
  {
    band: 1,
    id: 'pdf',
    excerpt: 'Lunavo aus Bremen spielt Rock mit Gitarre und Keyboard.',
    links: [
      'https://drive.proton.me/urls/secret#private',
      'https://other.example/artist',
    ],
  },
  { band: 2, id: 'excluded', excerpt: 'Wrong artist' },
]
assert.deepEqual(
  collectSources(b, threads, files, 'mail').map((x) => x.id),
  [232],
)
assert.deepEqual(
  collectSources(
    { ...b, researchDecisions: [{ source: 'mail:232', accepted: false }] },
    threads,
    files,
    'mail',
  ),
  [],
)
let calls = 0
let records = []
let config = { key: 'mock', autoAI: true, epk: { summary: false } }
const request = async (_, opts) => {
  calls++
  const payload = JSON.parse(opts.body)
  assert.equal(payload.store, false)
  assert.equal(payload.text.format.strict, true)
  assert.doesNotMatch(
    payload.input,
    /secret|Wrong artist|kontakt@|Eigener Text/,
  )
  const text = JSON.stringify({
    city: 'Berlin',
    genres: ['Rock', 'Disco'],
    lineup: 'Gitarre und Keyboard',
    text: 'Lunavo aus Bremen spielt Rock.',
    quotes: ['Lunavo aus Bremen spielt Rock'],
    links: [
      { index: 0, kind: 'video', title: 'Sommerwind (live)' },
      { index: 3, kind: 'profile', title: '' },
      { index: 12345, kind: 'profile', title: 'Made up' },
    ],
  })
  return {
    ok: true,
    json: async () => ({ status:'completed',output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    }),
  }
}
const jobs = profileChecks({
  config: async () => config,
  request,
  runInteractive: (fn) => fn(),
  check: (v) => assert(v),
  letters: { catalogue: async () => ({ threads }), invalidate() {} },
  query: async (sql, args) => {
    if (sql.startsWith('select state')) return { rows: [{ artists: [b] }] }
    if (sql.includes('from band_materials')) return { rows: files }
    if (sql.startsWith('select * from artist_checks')) return { rows: records }
    if (sql.startsWith('insert into artist_checks')) {
      const [band, scope, input_key, result, failed] = args
      records = records.filter((r) => r.scope !== scope)
      records.push({ band, scope, input_key, result, failed })
      return {}
    }
    throw Error(sql)
  },
})
await jobs.scan()
assert.equal(calls, 0)
await assert.rejects(jobs.start(1, 'mail'))
config.epk.summary = true
config.artistAuto = false
await jobs.scan()
assert.equal(calls, 0)
config.artistAuto = true
await Promise.all([jobs.scan(), jobs.scan()])
assert.equal(calls, 2)
const [mail, material] = (await jobs.read())[1]
assert.deepEqual(mail.genres, ['Rock'])
assert.equal(mail.city, '')
assert.equal(mail.summary, 'Lunavo aus Bremen spielt Rock.')
assert.equal(mail.links.length, 4)
assert.equal(mail.links[0].title, 'Sommerwind (live)')
assert.deepEqual(
  mail.links.map((l) => l.confirmed),
  [true, false, false, true],
)
assert(material.links[0].confirmed)
await jobs.scan()
assert.equal(calls, 2)
m.runs.push({ text: ' Neue Information.' })
await jobs.scan()
assert.equal(calls, 3)
await jobs.start(1, 'material')
assert.equal(jobs.activity()[1].state, 'running')
await new Promise((r) => setImmediate(r))
assert.equal(jobs.activity()[1].state, 'done')
assert.equal(calls, 4)
assert.equal(jobs.state(1).state, 'done')
assert.equal(b.press.text, 'Eigener Text')
const artist = {
  name: 'Nova & Band',
  receivedId: 901,
  email: 'music@novarock.example',
}
const runs = readText(`<p>Hier ist Nova aus Bremen.</p>
 <p>Live im Studio:<br><a href="https://youtu.be/AAAA">YouTube</a></p>
 <p>Aktuelle Single:<br><a href="https://www.youtube.com/watch?v=BBBB">YouTube</a></p>
 <p>Als zweiten Act möchte ich euch Echo vorschlagen: <a href="https://www.instagram.com/echo/">Instagram</a></p>
 <p>Mehr Infos <a href="https://another.example">Gast</a></p>
 <p>____________</p><p>Nova<br>Mail: music@novarock.example</p>
 <p>Homepage: <a href="https://novarock.example">Nova</a></p>
 <p>Instagram: <a href="https://instagram.com/novarock">Instagram</a></p>
 <p>Von: Veranstalter</p><a href="https://instagram.com/venue">Instagram</a>`)
const links = filter(runs, artist.email, artist.name)
assert.equal(links.length, 5)
assert(!links.some((l) => /echo|venue/.test(l.url)))
const sources = collectSources(
  artist,
  [{ group: [{ runs, links, id: 90, inbound: 901, email: artist.email }] }],
  [],
  'mail',
)
const result = await inspect(artist, sources, config, async (_, opts) => {
  const [doc] = JSON.parse(JSON.parse(opts.body).input).documents
  assert.equal(doc.links[0].before, 'Live im Studio:')
  assert.equal(doc.links[1].before, 'Aktuelle Single:')
  const text = JSON.stringify({
    city: '',
    genres: [],
    lineup: '',
    text: '',
    quotes: [],
    links: [
      { index: 0, kind: 'video', title: '' },
      { index: 1, kind: 'video', title: '' },
      { index: 2, kind: 'foreign', title: '' },
      { index: 3, kind: 'profile', title: '' },
    ],
  })
  return {
    ok: true,
    json: async () => ({ status:'completed',output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    }),
  }
})
assert.deepEqual(result.excluded, ['https://another.example/'])
assert.deepEqual(
  result.links.map((l) => l.confirmed),
  [true, true, true, false],
)
assert.deepEqual(
  result.links.slice(0, 2).map((l) => l.title),
  ['Live im Studio', 'Aktuelle Single'],
)
await jobs.start(1, 'all')
await new Promise((r) => setImmediate(r))
assert.deepEqual(jobs.activity()[1], { scope: 'all', state: 'running' })
jobs.endWeb(1, 'done')
assert.equal(jobs.activity()[1].state, 'done')
console.log(
  'Profile checks OK: wrapped mail, quotes, handles, evidence, permissions, cache, manual retry',
)

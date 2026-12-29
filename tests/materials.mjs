import { strict as assert } from 'node:assert'
import { materials, guess, classify, materialKinds } from '../server/materials.mjs'
import { identifyMailImages } from '../server/library.mjs'
import { Readable } from 'node:stream'

// Keep every original mail part, even when the profile displays it once.
const image = { name: 'Band.png', size: 4000, image: 'image/png', part: 0 }
const messages = [
  { id: 8, files: [{ ...image }, { ...image, part: 1 }, { part: 2 }] },
  { id: 9, files: [{ ...image, name: 'Kopie.png' }] },
  { id: 10, sent: true, files: [{ ...image }] },
]
const cache = new Map()
await identifyMailImages(messages, async (sql, args) => {
  assert.match(sql, /sha256\(f.bytes\)/)
  assert.deepEqual(args, [[8, 8, 9], [0, 1, 0]])
  return { rows: [
    { letter: 9, part: 0, hash: 'same' },
    { letter: 8, part: 1, hash: 'different' },
    { letter: 8, part: 0, hash: 'same' },
  ] }
}, cache)
assert.deepEqual(messages.map(m => m.files.map(f => f.hash)),
  [['same', 'different', undefined], ['same'], [undefined]])
const reload = [{ id: 8, files: [{ ...image }] }]
await identifyMailImages(reload, () => assert.fail('cached part reread'), cache)
assert.equal(reload[0].files[0].hash, 'same')
assert.equal(guess('Gruppenfoto.jpg', '', true), 'photo')
assert.equal(guess('Logo.png', '', true), 'logo')
assert.equal(guess('Stage_Plot.pdf'), 'rider')
assert.equal(guess('Biografie.pdf'), 'bio')
assert.equal(guess('Song.wav'), 'audio')
const answers = []
const mock = async (_, options) => {
  answers.push(JSON.parse(options.body))
  return {
    ok: true,
    json: async () => ({ status:'completed',output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text:
                answers.at(-1).text.format.name === 'bandinfo'
                  ? JSON.stringify({
                      text: 'Nova spielt Jazz.',
                      quotes: ['Nova spielt Jazz.'],
                    })
                  : '{"category":"bio"}',
            },
          ],
        },
      ],
    }),
  }
}
const config = async () => ({ model: 'test', key: 'test' })
await classify(
  await config(),
  'scan.png',
  'test@example.org https://example.org/secret',
  Buffer.from('thumb'),
  mock,
)
const sent = answers.pop().input[0].content
assert.ok(!/secret|@/.test(sent[0].text))
assert.equal(sent[1].type, 'input_image')
const stored = new Map()
async function query(sql, args) {
  if (sql.includes('bucko_workspace'))
    return { rows: [{ artist: { group: 4, name: 'Nova' } }] }
  if (sql.includes('insert into band_materials')) {
    const [
      id,
      band,
      name,
      hash,
      category,
      mime,
      content,
      excerpt,
      method,
      ,
      summary,
    ] = args
    stored.set(hash, {
      id,
      band,
      name,
      category,
      mime,
      size: content.length,
      excerpt,
      summary,
      method,
    })
    return { rows: [stored.get(hash)] }
  }
  if (sql.includes('hash=$2')) return { rows: [stored.get(args[1])] }
  throw Error('Unexpected query')
}
async function upload(name, text, request = mock, ai = true) {
  const form = new FormData()
  form.append('file', new Blob([text]), name)
  form.append('ai', String(ai))
  const r = new Response(form)
  const req = Readable.from([Buffer.from(await r.arrayBuffer())])
  req.headers = Object.fromEntries(r.headers)
  const handler = materials({
    query,
    config,
    request,
    runInteractive: (f) => f(),
    check: assert.ok,
  })
  return handler({
    req,
    match: ['', 4],
    reply: (code, data) => {
      assert.equal(code, 200)
      return data
    },
  })
}
const result = await upload('Info.txt', 'Nova spielt Jazz.')
assert.equal(result.item.method, 'ai')
assert.equal(result.item.summary, 'Nova spielt Jazz.')
assert.equal(result.item.category, 'bio')
assert.equal((await upload('copy.txt', 'Nova spielt Jazz.')).duplicate, true)
assert.equal(answers.length, 2)
const offline = await upload('Tech Rider.txt', 'Mic list', async () => ({
  ok: false,
}))
assert.equal(offline.item.category, 'rider')
assert.equal(offline.item.method, 'fallback')
assert.equal(
  (await upload('Lokal.txt', 'Bandinfo', mock, false)).item.method,
  'local',
)
const pdf = { name: 'EPK.pdf', mime: 'application/octet-stream' }
assert.deepEqual(materialKinds(pdf), ['bio','rider','logo','artwork','other'])
assert(materialKinds({name:'portrait.jpg',mime:'image/jpeg'}).includes('photo'))
const rename = materials({
  query: async (sql) => {
    if (sql.includes('bucko_workspace')) return { rows: [{ artist: { group: 4 } }] }
    if (sql.startsWith('select name,mime')) return { rows: [pdf] }
    assert.fail('Invalid category must be rejected before updating a PDF')
  },
  check: (condition, status) => { if (!condition) throw Error(String(status)) },
})
await assert.rejects(rename({match:['',4,'doc'],body:{category:'photo'}}), /400/)
const invalid = await upload('EPK.pdf', 'mock document', async (_, opts) => {
  const values = JSON.parse(opts.body).text.format.schema.properties.category.enum
  assert(!values.includes('photo'))
  return Response.json({status:'completed',output:[{
    type:'message',content:[{type:'output_text',text:'{"category":"photo"}'}],
  }]})
})
assert.equal(invalid.item.method, 'fallback')
assert.equal(invalid.item.category, 'bio')
assert.deepEqual(invalid.item.kinds, materialKinds(pdf))
await assert.rejects(upload('bad.exe', 'skipped'))
assert.equal(answers.length, 2)
console.log(
  'Material import, AI classification, duplicate, privacy and fallback OK',
)

import { strict as assert } from 'node:assert'
import { bandBios } from '../server/band-bios.mjs'
import { applications } from '../server/press.mjs'
const band = {
  id: 0,
  group: 0,
  email: 'nova@example.org',
  name: 'Nova',
  city: 'Bonn',
}
const source =
  'Wir sind Nova aus Bonn und spielen Jazz. Gerne würden wir bei euch spielen.'
const letters = { edition: 1, catalogue: async () => ({ threads }) }
const threads = [
  { group: [{ id: 7, email: band.email, runs: [{ text: source }] }] },
]
let calls = 0
let cached
const read = () => bios.read(band, applications(band, threads))
const c = { key: 'mock', autoAI: true, epk: { summary: false } }
const query = async (sql, args = []) => {
  if (sql.startsWith('select revision')) return { rows: [{ revision: 1 }] }
  if (sql.startsWith('select state')) return { rows: [{ artists: [band] }] }
  if (sql.startsWith('select 1')) return { rowCount: 1 }
  if (sql.startsWith('select distinct')) return { rows: [] }
  if (sql.startsWith('select band,')) return { rows: cached ? [cached] : [] }
  if (sql.startsWith('select status'))
    return { rows: cached?.input_key === args[1] ? [cached] : [] }
  if (sql.startsWith('insert into artist_bios')) {
    cached = { band: args[0], input_key: args[1], status: 'running' }
    return { rowCount: 1 }
  }
  if (sql.startsWith('update artist_bios')) {
    assert.equal(cached.input_key, args[1])
    Object.assign(cached, { status: args[2], summary: args[3] })
    return { rowCount: 1 }
  }
  throw Error(sql)
}
const bios = bandBios({
  letters,
  query,
  config: async () => c,
  runInteractive: (fn) => fn(),
  request: async (_, opts) => {
    calls++
    const sent = JSON.parse(opts.body)
    assert.equal(sent.store, false)
    assert.equal(sent.text.format.strict, true)
    const text = JSON.stringify({
      text: 'Nova aus Bonn spielt Jazz.',
      quotes: [source],
    })
    return {
      ok: true,
      json: async () => ({ status:'completed',output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
      }),
    }
  },
})
await bios.scan()
assert.equal(await read(), null)
c.epk.summary = true
c.autoAI = false
await bios.scan()
assert.equal(calls, 0)
c.autoAI = true
assert.equal((await read()).status, 'pending')
await Promise.all([bios.scan(), bios.scan()])
assert.equal((await read()).summary, 'Nova aus Bonn spielt Jazz.')
letters.edition++
await bios.scan()
assert.equal(calls, 1)
const copy = { ...band }
await bios.forChat([copy], threads)
assert.equal(copy.bandInfo, 'Nova aus Bonn spielt Jazz.')
band.press = { text: 'Eigener Text' }
assert.equal(await read(), null)
letters.edition++
await bios.scan()
assert.equal(calls, 1)
delete band.press
band.researchDecisions = [{ source: 'mail:7', accepted: false }]
assert.equal(await read(), null)
band.researchDecisions = []
threads[0].group[0].runs = [{ text: 'Nova spielt Rock.' }]
assert.equal((await read()).status, 'pending')
letters.edition++
await bios.scan()
assert.equal((await read()).status, 'empty')
assert.equal(calls, 2)
console.log(
  'Bandinfo permissions, cache, source changes, evidence and manual priority OK',
)

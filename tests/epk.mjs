import assert from 'node:assert/strict'
import { materials } from '../server/materials.mjs'
import { isProtonShare } from '../server/proton.mjs'
import { applications } from '../server/press.mjs'
const band = { group: 7, name: 'Nova', email: 'hi@nova.example' }
const link = 'https://drive.proton.me/urls/example#access'
assert.ok(isProtonShare(link))
assert.ok(!isProtonShare('https://drive.proton.me.example/urls/example#access'))
const threads = [
  {
    group: [
      {
        id: 2,
        email: band.email,
        subject: 'Gig',
        runs: [{ text: 'Wir sind Nova. EPK: ' }, { url: link, text: link }],
        files: [{ part: 0, size: 10779269, name: 'EPK.pdf' }],
      },
    ],
  },
]
assert.equal(applications(band, threads)[0].files[0].part, 0)
const epk = { drive: false, mail: false, sort: false, summary: false }
const results = []
let fetches = 0
const route = materials({
  query: async (sql, args) => {
    if (sql.includes('bucko_workspace')) return { rows: [{ artist: band }] }
    if (sql.includes('hash=$2')) return { rows: [] }
    if (sql.includes('insert into band_materials')) {
      results.push(args)
      return { rows: [{ id: args[0] }] }
    }
    throw Error('unexpected query')
  },
  letters: { catalogue: async () => ({ threads }) },
  check: (v, status) => {
    if (!v) throw Error(String(status))
  },
  config: async () => ({ key: 'test', epk }),
  request: async () => {
    fetches++
    throw Error('disabled')
  },
  runInteractive: (f) => f(),
  drive: async (url) => {
    if (url !== link) assert.equal(url, folder)
    return {
      files: [{ name: 'Bio.txt', bytes: Buffer.from('Wir sind Nova') }],
      skipped: 0,
    }
  },
})
const send = (body, get = false) =>
  route({ match: ['', 7, 'import'], body, get, reply: (_, x) => x })
await assert.rejects(send({ letter: 2, part: 0 }), /403/)
await assert.rejects(send({ letter: 2, url: link }), /403/)
epk.drive = true
await assert.rejects(send({ letter: 2, url: link + 'wrong' }), /404/)
await assert.rejects(send({ letter: 3, url: link }), /404/)
await send({ letter: 2, url: link })
await new Promise((r) => setImmediate(r))
assert.equal((await send({}, true)).status, 'done')
assert.equal(results[0][8], 'local')
assert.equal(fetches, 0)
console.log('EPK permissions, source binding, large PDF and offline import OK')

const folder =
  'https://drive.google.com/drive/folders/mockFolder12345?usp=sharing'
threads[0].group[0].runs[1] = { url: folder, text: folder }
await assert.rejects(send({ letter: 2, url: folder }), /403/)
await assert.rejects(
  send({ letter: 2, url: folder + 'x', allowGoogle: true }),
  /404/,
)
epk.drive = false
await assert.rejects(send({ letter: 2, url: folder, allowGoogle: true }), /403/)
epk.drive = true
await send({ letter: 2, url: folder, allowGoogle: true })
await new Promise((r) => setImmediate(r))
assert.equal((await send({}, true)).status, 'done')
assert.equal(results.at(-1).at(-1), 'google:2:mockFolder12345')
console.log('Google Drive one-time consent and matching source OK')

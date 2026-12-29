import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { savePressPhoto } from '../server/press-photos.mjs'
import { readWebKit } from '../server/web-kit.mjs'
import { materials } from '../server/materials.mjs'
import { chooseMaterialCover, selectPhoto } from '../server/material-photos.mjs'
import { withSuggestedKits } from '../server/profile-checks.mjs'
import { photoPages, reviewPublicPhotos, coverReview } from '../server/cover-review.mjs'
const root = 'https://nova.example/press'
const actor = { group: 7, name: 'Nova', email: 'nova@example.org' }
const image = readFileSync('src-tauri/icons/icon.png')
const sites = []
const pack = await readWebKit(
  root,
  async (url, type) => {
    sites.push(url)
    if (type === 'artist-page')
      return {
        url,
        bytes: Buffer.from(
          '<a href="/press/band.png">Foto</a><a href="/press/stage.pdf">Rider</a><a href="/press/bad.png">Ungültig</a><a href="https://other.example/file.jpg">Extern</a><a href="/song.mp3">Audio</a><a href="https://drive.google.com/drive/folders/share">Cloud</a>',
        ),
      }
    if (url.endsWith('band.png'))
      return { url, mime: 'image/png', bytes: image }
    if (url.endsWith('.pdf'))
      return { url, mime: 'application/pdf', bytes: Buffer.from('%PDF-1') }
    return { url, mime: 'image/png', bytes: Buffer.from('<html>') }
  },
  (fn) => fn(async () => Buffer.from('thumb')),
)
assert.equal(sites.length, 4)
assert.equal(pack.skipped, 1)
assert.deepEqual(
  pack.files.map((f) => f.name),
  ['band.png', 'stage.pdf'],
)
const links = [
  { source: 4, url: root, kit: true, confirmed: true },
  {
    source: 4,
    url: root + '/band.png',
    kit: true,
    page: root,
    confirmed: true,
  },
]
const findings = [{ links }]
assert.equal(withSuggestedKits([], [], findings, actor)[0].material.length, 1)
const saved = []
let calls = 0,
  coverCalls = 0
const config = { epk: { drive: true, sort: false, summary: false } }
const route = materials({
  config: async () => config,
  letters: { catalogue: async () => ({ threads: [] }) },
  profiles: { read: async () => ({ 7: findings }) },
  check: (ok, code = 400) => {
    if (!ok) throw Error(String(code))
  },
  query: async (sql, args) => {
    if (sql.includes('bucko_workspace')) return { rows: [{ artist: actor }] }
    if (sql.includes('hash=$2')) return { rows: [] }
    if (sql.includes('insert into band_materials')) {
      saved.push(args[2])
      return { rows: [{ id: args[0], category: args[4], mime: args[5], name: args[2] }] }
    }
    throw Error('Unexpected query')
  },
  webKit: async (url) => {
    assert.equal(url, root)
    calls++
    return pack
  },
  runInteractive: (fn) => fn(),
  chooseCover: async () => {
    coverCalls++
    return 'saved'
  },
})
const send = (body, get = false) =>
  route({ match: ['', 7, 'import'], body, get, reply: (_, data) => data })
async function finish() {
  for (let i = 0; i < 30; i++) {
    const r = await send({}, true)
    if (r.status !== 'running') return r
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw Error('Timeout')
}
const input = { url: root, letter: 4, allowWeb: true }
await assert.rejects(send({ ...input, prepare: true, allowWeb: false }), /403/)
await assert.rejects(send({ ...input, prepare: true, url: root + 'x' }), /404/)
await assert.rejects(send({ ...input, prepare: true, letter: 99 }), /404/)
assert.equal(calls, 0)
await send({ ...input, prepare: true })
const { ticket, options, status } = await finish()
assert.equal(status, 'select')
assert.equal(options.length, 2)
assert(!options[0].bytes)
assert.equal(saved.length, 0)
await assert.rejects(send({ ...input, ticket, selection: [2] }), /400/)
await assert.rejects(send({ ...input, ticket: 'wrong', selection: [0] }), /409/)
config.epk.drive = false
await assert.rejects(send({ ...input, ticket, selection: [0] }), /403/)
config.epk.drive = true
await send({ ...input, ticket, selection: [0] })
assert.equal((await finish()).cover, 'saved')
assert.equal(coverCalls, 1)
assert.deepEqual(saved, ['band.png'])
assert.equal(calls, 1)
await assert.rejects(send({ ...input, ticket, selection: [0] }), /409/)
await send({ ...input, prepare: true })
await send({ discard: (await finish()).ticket })
assert.equal((await finish()).status, 'idle')
const c = { model: 'mock', key: 'test', epk: { sort: true } }
const answer = (index) => async (_, opts) => {
  const body = JSON.parse(opts.body)
  assert.equal(body.store, false)
  assert.equal(
    body.input[0].content.filter((x) => x.type === 'input_image').length,
    1,
  )
  return Response.json({
    status: 'completed',
    output: [
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify({ index }) }],
      },
    ],
  })
}
const pics = [{ thumbnail: image }]
await assert.rejects(selectPhoto(c, 'Nova', pics, answer(2)), /Invalid/)
assert.equal(await selectPhoto(c, 'Nova', pics, answer(-1)), undefined)
let invalidations = 0
const params = {
  band: 7,
  artist: actor,
  query: async (sql, args) => {
    if (sql.startsWith('select id')) return { rows: [{ id: 'one' }] }
    if (sql.startsWith('select content')) return { rows: [{ content: image }] }
    assert(sql.includes('on conflict(band) do nothing'))
    assert.equal(args[2], 'one')
    return { rowCount: 1 }
  },
  config: async () => c,
  letters: { invalidate: () => invalidations++ },
  request: answer(0),
  resize: (fn) => fn(async () => image),
}
assert.equal(await chooseMaterialCover(params), 'saved')
assert.equal(
  await chooseMaterialCover({
    ...params,
    artist: { ...actor, approvedCover: 'mine' },
  }),
  'disabled',
)
assert.equal(
  await chooseMaterialCover({ ...params, query: async () => ({ rows: [] }) }),
  'unchanged',
)
const fromPdf = {
  file: { name: 'EPK.pdf', id: 'pdf', category: 'bio' },
  artist: actor,
  config: async () => c,
  read: async () => ({photos:[{width:512,height:512,data:image.toString('base64')}]}),
  resize: params.resize,
  request: answer(0),
  query: async (sql, args) => {
    assert(sql.includes("m.category='bio'"))
    assert.equal(args[4], 'pdf')
    assert.equal(args[5], actor.group)
    return { rows: [{ id: 'saved-image' }] }
  },
}
assert.equal(await savePressPhoto(fromPdf), 'saved-image')
assert.equal(await savePressPhoto({...fromPdf, request:answer(-1)}), undefined)
assert.equal(await savePressPhoto({...fromPdf, config: async () => ({...c,epk:{sort:false}})}), undefined)
const official = { ...actor, website: 'https://nova.example/' }
const pages = photoPages(official, [{ links: [
  { confirmed: true, url: 'https://nova.example/gallery' },
  { confirmed: true, url: 'https://others.example/gallery' },
  { confirmed: false, url: 'https://nova.example/photos' },
] }])
assert.deepEqual(pages, ['https://nova.example/gallery', official.website])
const reads = []
const webOptions = {
  read: async (url, type) => {
    reads.push(url)
    if (type === 'artist-page') return {
      url, mime: 'text/html',
      bytes: Buffer.from('<img src="/tour.png"><img src="https://other.example/img.jpg"><img src="/logo.png">'),
    }
    return { mime: 'image/png', bytes: image }
  },
  resize: params.resize,
  request: answer(0),
}
assert.equal(await reviewPublicPhotos(actor, pages, c, async () => false, webOptions), undefined)
const chosen = await reviewPublicPhotos(actor, pages, c, async () => true, webOptions)
assert.equal(chosen.source, pages[0])
assert.deepEqual(reads, [...pages, 'https://nova.example/tour.png'])
let claimed = 0
await coverReview({
  config: async () => ({ ...c, autoAI: true, assistance: { sites: true } }),
  profiles: { read: async () => ({ 7: [], 8: [] }), activity: () => ({}) },
  query: async (sql, args) => {
    if (!args) return { rows: [
      { band: 7, artist: official, status: 'hidden' },
      { band: 8, artist: { ...official, group: 8, approvedCover: 'mine' } },
    ] }
    assert.equal(args[0], 7)
    claimed++
    return { rowCount: 1 }
  },
  runInteractive: () => assert.fail('Hidden or chosen covers must stay unchanged'),
})()
assert.equal(claimed, 1)
c.epk.sort = false
assert.equal(await chooseMaterialCover(params), 'disabled')
assert.equal(invalidations, 1)
console.log(
  'Web EPK, consent, file selection, deletion of temporary selection, cover choice and manual priority OK',
)

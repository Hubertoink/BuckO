import assert from 'node:assert/strict'
import {
  googleFolder,
  readGoogleFolder,
  driveEntries,
} from '../server/google-drive.mjs'
const id = 'AbC_D-1234567'
const link = 'https://drive.google.com/drive/folders/' + id + '?usp=sharing'
assert.equal(googleFolder(link).id, id)
for (const raw of [
  'http://drive.google.com/drive/folders/' + id,
  link.replace('.com', '.com.fake'),
  link.replace('drive.google', 'x@drive.google'),
  link.replace('folders', 'files'),
])
  assert(!googleFolder(raw))
const entry = (href, name) =>
  '<div class="flip-entry"><a href="' +
  href +
  '"><div class="flip-entry-title">' +
  name +
  '</div></a></div>'
const root =
  entry(
    'https://drive.google.com/file/d/textfile123456/view',
    'Pressetext.txt',
  ) +
  entry('https://drive.google.com/file/d/recording1234/view', 'Preview.mp3') +
  entry('https://drive.google.com/drive/folders/subfolder1234', 'Unterordner') +
  entry('https://attacker.example/file/d/invalid12345/view', 'Wrong.pdf')
const sub =
  entry(link, 'loop') +
  entry('https://drive.google.com/file/d/badfile12345/view', 'Test.pdf') +
  entry('https://drive.google.com/file/d/private1234/view', 'Private.txt')
const result = []
let hits = 0
const pack = await readGoogleFolder(
  link,
  async (f) => result.push(f),
  async (url, options) => {
    hits++
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'manual')
    const shared = new URL(url)
    const file = shared.searchParams.get('id')
    assert(
      ['drive.google.com', 'drive.usercontent.google.com'].includes(
        shared.hostname,
      ),
    )
    if (file === id) return new Response(root)
    if (file === 'subfolder1234') return new Response(sub)
    if (file === 'textfile123456')
      return new Response('Text', { headers: { 'Content-Type': 'text/plain' } })
    if (file === 'private1234')
      return new Response('<html>login</html>', {
        headers: { 'Content-Type': 'text/html' },
      })
    if (file === 'badfile12345')
      return new Response('', {
        status: 302,
        headers: { location: 'https://outside.example/files' },
      })
    throw Error('unexpected request')
  },
)
assert.equal(hits, 5)
assert.equal(pack.skipped, 3)
assert.equal(result.length, 1)
assert.equal(result[0].name, 'Pressetext.txt')
assert.equal(result[0].bytes.toString(), 'Text')
assert.equal(
  driveEntries(
    '<table><tr data-id="realfile12345"><td>Bandfoto.jpg</td></tr></table>',
  )[0].name,
  'Bandfoto.jpg',
)
await assert.rejects(
  readGoogleFolder(
    link,
    () => {},
    async () => new Response('Login', { status: 403 }),
  ),
)
console.log(
  'Public folder, subfolder, redirects, file selection, circular links and private shares OK',
)

const { collectSources, inspect, withSuggestedKits } =
  await import('../server/profile-checks.mjs')
const b = { name: 'Zebra', email: 'z@example.org', receivedId: 123 }
const mail = {
  id: 12,
  inbound: 123,
  email: b.email,
  subject: 'Zebra',
  runs: [
    { text: 'Unsere Fotos und die Vita liegen hier: ' },
    { text: 'Ordner', url: link },
  ],
  links: [{ url: link }],
}
const threads = [{ group: [mail] }]
const batch = collectSources(b, threads, [], 'mail')
const found = await inspect(
  b,
  batch,
  { key: 'mock', model: 'test' },
  async (_, opts) => {
    const input = JSON.parse(opts.body).input
    assert(!input.includes(id))
    const hint = JSON.parse(input).documents[0].links[0]
    assert.equal(hint.provider, 'Google Drive')
    assert.match(hint.before, /Fotos und die Vita/)
    assert.equal(hint.url, undefined)
    const text = JSON.stringify({
      city: '',
      genres: [],
      text: '',
      quotes: [],
      lineup: '',
      links: [{ index: 0, kind: 'presskit', title: '' }],
    })
    return {
      ok: true,
      json: async () => ({ status:'completed',output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
      }),
    }
  },
)
assert.equal(withSuggestedKits([], threads, [found])[0].material[0].url, link)
assert.deepEqual(withSuggestedKits([], [], [found]), [])
assert.equal(found.links.length, 0)
console.log(
  'Context-only AI suggestion, redacted folder and verified original OK',
)

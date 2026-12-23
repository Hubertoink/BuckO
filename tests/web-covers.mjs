import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { download, findCover, previewLinks } from '../server/web-covers.mjs'
const bytes = readFileSync('src-tauri/icons/icon.png')
const name = 'Red Comet'
const page = 'https://music.example.org/about'
const src = 'https://music.example.org/red.png'
const html =
  '<title>Red Comet | Offizielle Seite</title><meta property="og:image" content="/red.png"><meta name="twitter:image" content="/red.png">'
assert.deepEqual(previewLinks(html, page, name), [src])
assert.deepEqual(previewLinks(html, page, 'Unrelated'), [])
assert.deepEqual(
  previewLinks(
    '<title>Red Comet</title><meta property="og:image" content="data:example">',
    page,
    name,
  ),
  [],
)
const picture = { bytes, mime: 'image/png' }
const website = await findCover(name, [page], async (url, type) => {
  if (type === 'page') return { url, bytes: Buffer.from(html) }
  assert.equal(url, src)
  return picture
})
assert.equal(website.kind, 'website')
assert.equal(website.source, page)
const item = {
  name,
  id: 6,
  picture_big:
    'https://cdn-images.dzcdn.net/images/artist/abcdefabcdefabcdefabcdefabcdefab/image.jpg',
}
function mock(artists, albums = []) {
  return async (url, type) => {
    if (type === 'image') return picture
    assert.equal(type, 'json')
    assert.equal(new URL(url).searchParams.get('q'), name)
    return {
      bytes: Buffer.from(
        JSON.stringify({ data: url.includes('/artist?') ? artists : albums }),
      ),
    }
  }
}
assert.equal((await findCover(name, [], mock([item]))).kind, 'artist')
const bySite = await findCover(
  'RedCometmusic',
  ['https://redcometmusic.example.org/'],
  async (url, type) =>
    type === 'page'
      ? { bytes: Buffer.from('<title>Red Comet</title>'), url }
      : mock([item])(url, type),
)
assert.equal(bySite.kind, 'artist')
assert.equal(
  await findCover(name, [], mock([{ ...item, name: 'Red Comet Tribute' }])),
  null,
)
assert.equal(await findCover(name, [], mock([item, { ...item, id: 7 }])), null)
assert.equal(
  await findCover(
    name,
    [],
    mock([{ ...item, picture_big: 'https://unrelated.example.net/red.jpg' }]),
  ),
  null,
)
assert.equal(
  (
    await findCover(
      name,
      [],
      mock(
        [],
        [
          {
            id: 12,
            artist: item,
            cover_big: item.picture_big.replace('/artist/', '/cover/'),
          },
        ],
      ),
    )
  ).kind,
  'album',
)
assert.equal(
  await findCover('private@example.org', [], async () => assert.fail()),
  null,
)
for (const url of [
  'http://example.org',
  'https://127.0.0.1',
  'https://localhost',
  'https://example.org:9000',
])
  await assert.rejects(download(url, 'page', AbortSignal.timeout(500)))
console.log('Website, artist, album, ambiguous name, source checks OK')

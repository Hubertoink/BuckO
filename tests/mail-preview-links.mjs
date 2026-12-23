import assert from 'node:assert/strict'
import { collapsePreviewLinks } from '../src/mailPreviewLinks.ts'
import { readText } from '../server/media.mjs'

const url = 'https://youtu.be/example1234'
const title = 'Nova - Live (Demo)'
const anchor = (text) => '<a href="' + url + '">' + text + '</a>'
const card = [
  '<img alt="maxresdefault.jpg">',
  title,
  'youtu.be',
  'Nova',
  'youtu.be',
]
  .map(anchor)
  .join('<br>')
const imported = readText('<p>Vorher</p>' + card + '<p>Nachher</p>')
assert.equal(imported.filter((r) => r.url).length, 5)
const visible = collapsePreviewLinks(imported)
assert.deepEqual(
  visible.filter((r) => r.url),
  [{ url, text: title }],
)
assert.equal(
  visible.map((r) => r.text).join(''),
  'Vorher\n\n' + title + '\n\nNachher\n\n',
)
assert.equal(imported.filter((r) => r.url).length, 5)

const link = { url, text: title }
const space = { text: ' \n' }
for (const other of [
  { ...link, url: url + '?t=80' },
  { ...link, url: 'https://youtu.be/other' },
  { ...link, quoted: true },
  { ...link, text: 'Andere Beschriftung' },
]) {
  const original = [link, space, other]
  assert.deepEqual(collapsePreviewLinks(original), original)
}
const separate = [link, { text: 'Erneut verlinkt' }, link]
assert.deepEqual(collapsePreviewLinks(separate), separate)
assert.deepEqual(collapsePreviewLinks([link, space, link, space]), [
  link,
  space,
])
console.log(
  'Preview title, distinct links, quoted sections and surrounding text OK',
)

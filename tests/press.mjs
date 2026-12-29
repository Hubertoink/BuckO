import assert from 'node:assert/strict'
import {
  applications,
  readPDF,
  summarizePress,
  verifiedBio,
} from '../server/press.mjs'
const band = { name: 'Nova!', email: 'nova+booking@example.org' }
const share = 'https://drive.proton.me/urls/example#private'
const insta = 'https://www.instagram.com/novatheband/'
const m = {
  id: 1,
  email: 'agency@example.org',
  subject: 'Nova!',
  runs: [
    { text: 'Unser Kalender\n', url: 'https://example.org' },
    {
      text: 'Am Montag schrieb Nova:\nNova! aus Bonn spielt Jazz.\nLineup:\nAlice – Bass\nEPK: ',
      quoted: true,
    },
    { text: 'Presse', url: share, quoted: true },
    { text: '\nInstagram: ' },
    { text: 'Link', url: insta },
    { text: '\nKontakt: ' + band.email + '\n--\n' },
    { text: 'Instagram', url: 'https://instagram.com/club/' },
  ],
}
const find = (messages, b = band) => applications(b, [{ group: messages }])
const [a, ...others] = find([m, { ...m, id: 2 }])
assert.equal(others.length, 0)
assert.equal(a.forwarded, true)
assert.deepEqual(
  a.material.map((x) => x.url),
  [share, insta],
)
assert.match(a.text, /Alice/)
assert.ok(!a.text.includes('Kontakt'))
assert.deepEqual(find([m], { ...band, email: 'booking@example.org' }), [])
assert.deepEqual(find([m], { ...band, name: 'Novi' }), [])
assert.deepEqual(
  find([
    { ...m, sent: true },
    { ...m, analysis: { type: 'spam' } },
  ]),
  [],
)
assert.deepEqual(
  find([m], {
    ...band,
    researchDecisions: [{ source: 'mail:1', accepted: false }],
  }),
  [],
)
const pdf = { name: 'Press.pdf', part: 3, size: 200 }
assert.equal(find([{ ...m, files: [pdf] }])[0].files[0].part, 3)
await assert.rejects(readPDF(Buffer.from('%PDF-invalid')))
const summary = await summarizePress(
  band,
  a.text + ' ' + share + ' ' + band.email,
  { model: 'mock' },
  async (_, opts) => {
    assert.ok(!opts.body.includes('private'))
    assert.ok(!opts.body.includes(band.email))
    return {
      ok: true,
      json: async () => ({ status:'completed',output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: JSON.stringify({
                  text: 'Nova! spielt Jazz.',
                  quotes: ['Nova! aus Bonn spielt Jazz.'],
                }),
              },
            ],
          },
        ],
      }),
    }
  },
)
assert.equal(summary, 'Nova! spielt Jazz.')
console.log('Forwarding, EPK, profile, exclusions and PDF checks OK')
const example =
  'Wir sind Nova! aus Bonn und spielen Jazz. Gerne würden wir bei euch spielen.'
const check = (text) => verifiedBio(band, example, { text, quotes: [example] })
const minimal = (proof) =>
  summarizePress(band, example, { model: 'test' }, async () => ({
    ok: true,
    json: async () => ({ status:'completed',output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({
                text: 'Nova! spielt Rock.',
                quotes: [example],
                short: 'Nova! spielt Jazz.',
                proof,
              }),
            },
          ],
        },
      ],
    }),
  }))
assert.equal(await minimal(example), 'Nova! spielt Jazz.')
assert.equal(await minimal('Nova! spielt Jazz.'), null)
assert.equal(await minimal('spielen Jazz.'), null)
const duo =
  'Wir sind Nova aus Bonn und erzeugen mit Gitarre und Gesang einen großen Sound.'
assert.equal(
  verifiedBio(band, duo, {
    text: 'Nova erzeugt mit Gitarre und Gesang einen großen Sound.',
    quotes: [duo],
  }),
  'Nova erzeugt mit Gitarre und Gesang einen großen Sound.',
)
assert.equal(
  check('Nova! aus Bonn spielt Jazz. Die Band spielt seit 1990 Rock.'),
  'Nova! aus Bonn spielt Jazz.',
)
assert.equal(check('Nova! aus Köln spielt Jazz. Die Band spielt Rock.'), null)
assert.equal(
  check('Nova! aus Bonn spielt Jazz.'),
  'Nova! aus Bonn spielt Jazz.',
)
for (const text of [
  'Nova! aus Köln spielt Jazz.',
  'Nova! spielt Rock.',
  'Nova! spielt seit 2022 Jazz.',
  'Nova! würde gerne bei euch spielen.',
  'Andere spielen Jazz.',
  'Nova!',
  'Nova! spielt Jazz. www.nova.de',
])
  assert.equal(check(text), null)
assert.equal(
  verifiedBio(band, example, {
    text: 'Nova! spielt Rock.',
    quotes: ['Nova! spielt Rock.'],
  }),
  null,
)

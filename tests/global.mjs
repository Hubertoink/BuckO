import { launch } from './browser.mjs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { inspectBand, workspaceChat } from '../server/workspace-chat.mjs'

const question = 'Welche Bands interessieren sich explizit für das Sternfest?'
const samples = [
  ['Nova Trio', 'Wir würden gern beim Sternfest spielen.'],
  ['Echo Duo', 'Ist das Sternfest am Samstag oder eine Woche später?'],
  [
    'Solo',
    'Nein danke.\nOn Friday, Alex wrote:\nWir würden gern beim Sternfest spielen.',
  ],
]
const thread = (id, ...parts) => ({
  id,
  folder: 3,
  group: parts.map(([sender, text, sent = false], i) => ({
    id: id * 10 + i,
    subject: 'Live',
    sender,
    sent,
    stamp: '2024-01-02T00:00:00Z',
    runs: [{ text }],
  })),
})
const threads = samples.map((v, i) => thread(i + 1, v))
threads.push(
  thread(
    4,
    ['Club', 'Wir würden gerne beim Sternfest spielen.', true],
    ['Piano', 'Wir haben leider nicht frei.'],
  ),
  thread(
    5,
    ['Club', 'Wollt ihr beim Sternfest auftreten?', true],
    ['Quartett', 'Ja, wir sind dabei!'],
  ),
)
const pitch = thread(
  19,
  ['Act', 'Wir sind Beispiel.'],
  ...Array.from({ length: 15 }, () => ['Crew', 'Terminplanung '.repeat(400)]),
  ['Duo', 'Aprillicht spielt Punk.'],
  ...Array.from({ length: 12 }, () => ['Crew', 'Weitere Infos.']),
)
const bandCheck = await inspectBand(
  { key: 'mock', model: 'test' },
  pitch.group,
  'Suche Aprillicht',
  async (url, opts) => {
    const { messages } = JSON.parse(JSON.parse(opts.body).input)
    assert.ok(messages.some((m) => m.id === 190))
    const hit = messages.find((m) => m.body.includes('Aprillicht'))
    assert.ok(hit)
    assert.ok(messages.length <= 10)
    const result = {
      name: 'Aprillicht',
      genres: ['Punk', 'Metal'],
      city: 'Falsch',
      sources: [{ id: hit.id, quote: 'Aprillicht spielt Punk.' }],
    }
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify(result) }],
        },
      ],
    })
  },
)
assert.equal(bandCheck.city, '')
assert.deepEqual(bandCheck.genres, ['Punk'])
const state = {
  artists: [
    { id: 0, group: 0, name: 'Quartett', bandTags: ['Jazz'], status: 1 },
  ],
  events: [
    { band: 0, date: '2027-01-01', time: '19:30', role: 'Support', kind: 2 },
  ],
}
let plan = { intent: 'interest', mail: true, terms: ['Sternfest'] }
let received
const ask = (other = {}) =>
  workspaceChat({
    question,
    c: { key: 'mock', model: 'test' },
    threads,
    state,
    request: async (url, opts) => {
      const payload = JSON.parse(opts.body)
      const input = JSON.parse(payload.input)
      if (input.sources) received = input
      const result = input.sources
        ? {
            answer: 'Termin um 19:30',
            findings: [
              ...input.sources.map((r) => ({
                id: r.id,
                quote: r.text,
                band: r.sender || r.band,
                kind: r.sender === 'Quartett' ? 'acceptance' : 'application',
              })),
              ...(plan.mail
                ? [
                    {
                      id: 1,
                      quote: 'Erfundener Beleg',
                      kind: 'application',
                      band: 'Erfunden',
                    },
                  ]
                : []),
            ],
          }
        : plan
      return Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: JSON.stringify(result) }],
          },
        ],
      })
    },
    ...other,
  })
const answer = await ask()
assert.deepEqual(
  answer.sources.map((s) => s.label),
  ['Nova Trio', 'Quartett'],
)
assert.equal(answer.scanned, 7)
plan = { intent: 'question', mail: true, terms: [] }
const fallback = await ask({
  question:
    'Habe ich Bands, die sich explizit für das Sternfest interessieren?',
  threads: [
    threads[0],
    thread(10, ['Trio', 'Wir würden gerne beim Tanzfest spielen.']),
    thread(11, ['Quartett', 'Beim Sternfest sind wir nicht dabei.']),
  ],
})
assert.deepEqual(
  fallback.sources.map((r) => r.label),
  ['Nova Trio'],
)
plan = { intent: 'interest', mail: true, terms: ['Sternfest'] }
assert.equal(answer.sources[1].message, 51)
assert(!received.sources.some((r) => r.sender === 'Solo'))
assert.equal((await ask({ thread: 2 })).sources.length, 0)
assert.match(
  (
    await ask({
      question: 'Sende eine Mail an Nova',
      request: () => assert.fail(),
    })
  ).text,
  /versende keine/,
)
const proposalThread = thread(23, ['Nova Trio', 'Wie geht es weiter?'])
const support = thread(24, ['Echo Duo', 'Private Rückfrage'])
support.group[0].email = 'music@example.org'
support.group[0].links = [{ url: 'https://youtu.be/example?si=123' }]
const draftState = {
  artists: [
    {
      id: 0,
      group: 0,
      name: 'Echo Duo',
      email: 'music@example.org',
      bandTags: [],
    },
    {
      id: 1,
      group: 1,
      name: 'Other',
      email: 'other@example.org',
      bandTags: [],
    },
  ],
  events: [],
}
for (const scope of [undefined, 23]) {
  const requests = []
  const reply = await ask({
    thread: scope,
    question:
      'Schreib einen Antwortentwurf an Nova Trio mit E-Mail und YouTube-Link von Echo Duo.',
    threads: [proposalThread, support],
    state: draftState,
    request: async (url, opts) => {
      const payload = JSON.parse(opts.body)
      const input = JSON.parse(payload.input)
      requests.push(payload.text.format.name)
      const planning = requests.length === 1
      if (!planning) {
        assert.equal(input.contacts.length, 1)
        assert.equal(input.contacts[0].band, 'Echo Duo')
        assert.deepEqual(
          input.contacts[0].fields.map((f) => f.label),
          ['E-Mail', 'YouTube'],
        )
        assert(input.sources.some((s) => s.text === 'Wie geht es weiter?'))
        if (scope)
          assert(!input.sources.some((s) => s.text === 'Private Rückfrage'))
        assert(!payload.input.includes('music@example.org'))
      }
      const result = planning
        ? { intent: scope ? 'draft' : 'refuse', terms: ['Nova Trio'] }
        : {
            text: 'Hallo!\n\n[[K1]] und [[K2]] fake@example.com https://fake.example/ [[K9]]',
          }
      return Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: JSON.stringify(result) }],
          },
        ],
      })
    },
  })
  assert.equal(reply.draft, true)
  assert.deepEqual(requests, ['workspace_search', 'workspace_draft'])
  assert.equal(
    reply.text,
    'Hallo!\n\nmusic@example.org und https://youtu.be/example [E-Mail ergänzen] [Link ergänzen] [Kontakt ergänzen]',
  )
}
const many = await ask({
  threads: Array.from({ length: 140 }, (_, i) =>
    thread(i + 1, ['Test', 'Sternfest ' + 'x'.repeat(2000)]),
  ),
})
assert(many.partial && many.excerpts && many.inspected < many.total)
plan = {
  intent: 'question',
  mail: false,
  calendar: true,
  artists: true,
  terms: ['Quartett'],
}
const date = await ask({
  question: 'Wann spielt das Quartett?',
  history: [{ question, answer }],
})
assert.equal(date.text, 'Termin um 19:30')
assert.equal(received.previous[0].references[0], 'Nova Trio')
assert.deepEqual(
  date.sources.map((r) => r.type),
  ['calendar', 'artist'],
)
plan = { intent: 'question', mail: true, terms: ['Bluesrock'] }
const historyAnswer = await ask({
  question: 'Wer spielt Bluesrock?',
  threads: [
    thread(8, [
      'Club',
      'Klingt gut.\nFrom: T\nWir sind Trio X und spielen Bluesrock.',
      true,
    ]),
  ],
})
assert.ok(
  historyAnswer.sources.some(
    (s) =>
      s.type === 'quotedHistory' &&
      s.message === 80 &&
      s.quote.includes('Bluesrock'),
  ),
)
assert.ok(
  !received.sources.some(
    (s) => s.type === 'venue' && s.text.includes('Bluesrock'),
  ),
)
console.log('Workspace search and verification OK')
if (process.env.BUCKO_MOCK_WEB) {
  const { browser, page: p } = await launch()
  const click = (name) =>
    p.getByRole('button', { name, exact: true }).first().click()
  p.setDefaultTimeout(7500)
  try {
    await p.setViewportSize({ width: 1400, height: 840 })
    await p.goto('http://127.0.0.1:4897')
    await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
    await p
      .getByLabel('Passwort', { exact: true })
      .fill(process.env.BUCKO_PASSWORD)
    await click('Anmelden')
    await p.locator('.listtitle').waitFor()
    const post = (path, data) =>
      p.evaluate(
        async ([path, data]) =>
          (
            await fetch('/api/' + path, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(data),
            })
          ).status,
        [path, data],
      )
    assert.equal(
      await post('settings', { key: 'mock', autoAI: false, autoBand: false }),
      200,
    )
    for (const [sender, text] of samples) {
      const source = Buffer.from(
        [
          'From: ' + sender + ' <' + randomUUID() + '@example.org>',
          'To: venue@example.org',
          'Subject: Sommer ' + sender,
          'Message-ID: <' + randomUUID() + '@example.org>',
          'Content-Type: text/plain; charset=utf-8',
          '',
          text,
        ].join('\r\n'),
      ).toString('base64')
      assert.equal(await post('import', { source }), 200)
    }
    await p.reload()
    await p.locator('.mailRow').filter({ hasText: 'Echo Duo' }).first().click()
    await click('Chat öffnen')
    assert.equal(
      await p
        .getByRole('button', { name: 'Gesamter Workspace' })
        .getAttribute('aria-pressed'),
      'true',
    )
    await p.getByLabel('Frage stellen').fill(question)
    await click('Frage senden')
    await p.locator('.chatSource').waitFor()
    assert.equal(await p.locator('.chatSource').count(), 1)
    assert.match(await p.locator('.chatSource').innerText(), /Nova Trio/)
    await p.waitForTimeout(300)
    await p.screenshot({ path: 'test-results/global.png' })
    await p.locator('.chatSource .sourceMail').click()
    await p.locator('.mailModal .sourceCard .richMail').waitFor()
    await click('Mail schließen')
    await click('Dieser Verlauf')
    assert.equal(await p.locator('.chatSource').count(), 0)
    await p.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.copied = text
          },
        },
      }),
    )
    await p.getByLabel('Frage stellen').fill('Schreib mir einen Antwortentwurf')
    await click('Frage senden')
    await click('Vorschlag kopieren')
    assert.equal(
      await p.evaluate(() => window.copied),
      'Hallo!\n\nDanke für eure Nachricht.',
    )
    await p.screenshot({ path: 'test-results/chat-draft.png' })
    await click('Gesamter Workspace')
    await click('Artists')
    await p.locator('.chatSource').waitFor()
    console.log('Global chat UI OK')
  } finally {
    await browser.close()
  }
}

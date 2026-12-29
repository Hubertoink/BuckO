import { launch } from './browser.mjs'
import { folderHits } from '../server/mail-search.mjs'
import { artistHint, researchWeb } from '../server/research.mjs'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { strict as assert } from 'node:assert'
import {
  groupLetters,
  repliesByIncoming,
  calendarHint,
  assignSides,
  conversationInput,
  judge,
  quotedProfile,
  artistFor,
  replyAcceptance,
} from '../server/conversations.mjs'
import { readText, artistLinkFilter } from '../server/media.mjs'
import { decode, analyze } from '../server/organize.mjs'
// Uses only the isolated test instance.
const handle = { name: 'Novamusic', website: 'https://novamusic.example/' }
assert.equal(artistHint(handle), 'Nova')
assert.equal(artistHint({ ...handle, website: 'https://agency.example/' }), '')
const findings = await researchWeb(
  handle,
  { key: 'mock', model: 'test' },
  [],
  async (url, opts) => {
    const payload = JSON.parse(opts.body)
    assert.equal(JSON.parse(payload.input).nameHint, 'Nova')
    const sources = [
      { url: 'https://www.novamusic.example/' },
      { url: 'https://other.example/' },
    ]
    const rows = [
      { name: 'Not Nova', url: handle.website },
      { name: 'Nova', url: handle.website, genres: ['Rock'] },
      { name: 'Nova', url: 'https://other.example/' },
      { name: 'Novamusic', url: 'https://unverified.example/' },
    ]
    return Response.json({
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { sources } },
        {
          type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify(rows) }],
        },
      ],
    })
  },
)
assert.equal(findings.length, 1)
assert.equal(findings[0].alias, 'Nova')
assert.equal(findings[0].confirmed, false)
const messages = [
  { id: 10, runs: [{ text: 'Sommerauftritt' }], files: [] },
  { id: 11, sent: true, runs: [{ text: 'Zusage' }], files: [] },
]
const mailbox = {
  threads: [{ id: 10, folder: 7, group: messages }],
  trash: [{ id: 3, group: [messages[0]] }],
}
assert.equal(folderHits(mailbox, 0, 'Sommer').size, 0)
assert.equal(folderHits(mailbox, 7, 'Sommer').get(10), 10)
assert.equal(folderHits(mailbox, 2, 'Sommer').size, 0)
assert.equal(folderHits(mailbox, 2, 'Zusage').get(10), 11)
assert.equal(folderHits(mailbox, 4, 'Sommer').get(3), 10)

const filterLinks = artistLinkFilter(
  [
    {
      sent: true,
      email: 'me@venue.example',
      runs: readText('', 'https://club.example/'),
    },
  ],
  'me@venue.example',
)
const candidate = readText(
  '<a href="https://artist.example">Nova</a><a href="https://venue.example">Venue</a><a href="https://club.example">Club</a><blockquote><a href="https://spotify.com/fake">Quote</a></blockquote><p>On Sunday, Alex wrote:</p><a href="https://youtube.com/other">Other</a>',
)
assert.equal(candidate.filter((r) => r.url).length, 5)
assert.deepEqual(
  filterLinks(candidate).map((r) => r.text),
  ['Nova'],
)
const prompt = 'Tagge akustische Konzerte als Akustik.'
const extracted = await analyze(
  'mock',
  {
    subject: 'Anfrage',
    body: 'Wir spielen akustisch',
    promptRules: [
      { enabled: false, prompt: 'Pausiert' },
      { enabled: true, prompt },
    ],
  },
  '',
  async (_url, opts) => {
    const payload = JSON.parse(opts.body)
    assert.deepEqual(JSON.parse(payload.input).promptRules, [
      { rule: 1, prompt },
    ])
    assert(payload.text.format.schema.required.includes('ruleHits'))
    const result = {
      type: 'booking',
      band: '',
      city: '',cityProof:'',
      genres: [],
      dates: [],
      evidence: 'akustisch',
      confidence: 0.92,
      support: false,
      intent: 'overview',
      ruleHits: [
        { rule: 1, tag: 'Falsch', quote: 'erfunden' },
        { rule: 1, tag: 'Akustik', quote: 'akustisch' },
        { rule: 3, tag: 'Fremd', quote: 'akustisch' },
      ],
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
assert.deepEqual(
  extracted.ruleHits.map((r) => r.tag),
  ['Akustik'],
)
const testPair = [
  {
    id: 1,
    stamp: '2026-12-11T00:00:00Z',
    email: 'p@example.org',
    subject: 'Konzert Test',
    messageId: '<a>',
    refs: [],
    sent: false,
    runs: [{ text: 'Wann ist das Konzert?' }],
  },
  {
    id: 2,
    stamp: '2026-12-13T00:00:00Z',
    email: 'venue@example.org',
    subject: 'AW: Konzert Test',
    messageId: '<b>',
    refs: ['<a>'],
    to: 'p@example.org',
    recipients: ['p@example.org'],
    sent: false,
    analysis: { type: 'confirmation', band: 'Test' },
    runs: [
      {
        text: 'Der Auftritt am 9. Januar ist fix.\n\nFrom: P\nZitierter Text',
      },
    ],
  },
]
const sentReply = { ...testPair[1], sent: true }
const laterQuestion = { ...testPair[0], id: 4, stamp: '2026-12-15T00:00:00Z' }
const forwarded = {
  ...sentReply,
  id: 3,
  stamp: '2026-12-14T00:00:00Z',
  to: 'other@example.org',
  recipients: ['other@example.org'],
}
assert.deepEqual(
  [...repliesByIncoming([testPair[0], sentReply, forwarded, laterQuestion])],
  [[1, 2]],
)
assert.equal(repliesByIncoming([testPair[0], forwarded]).size, 0)
assert.equal(repliesByIncoming([sentReply, laterQuestion]).size, 0)
assert.equal(
  repliesByIncoming([
    testPair[0],
    sentReply,
    { ...forwarded, recipients: ['other@example.org', 'P@example.org'] },
  ]).get(1),
  3,
)
const invite = {
  ...testPair[1],
  sent: true,
  stamp: '2026-12-10',
  runs: [
    {
      text: 'Wir suchen noch eine Opening Band für den 16. Mai (sic!) 2027. Würde das passen?',
    },
  ],
}
const answer = {
  ...testPair[0],
  runs: [
    {
      text: 'Wir haben noch nichts geplant. Ich trage das in den Kalender ein. Danke!',
    },
  ],
}
const acceptance = replyAcceptance([invite, answer], { status: 'open' })
// A reply header's send date must not compete with the concert date.
for (const header of [
  'Club <club@example.org> schrieb am Dienstag, 22. Dezember 2026 um 18:43:',
  'Club <club@example.org> wrote on Tuesday, December 22, 2026 at 18:43:',
  'Club schrieb am Dienstag, 22. Dezember 2026\num 18:43:',
]) {
  const offer = 'Wollt ihr am 16.05.2027 mit Echo spielen? Ein Spot ist frei.'
  const quote = 'Wir sind gerne dabei!'
  const group = [
    { ...invite, runs: [{ text: offer }] },
    { ...answer, runs: [{ text: quote + '\n\n' + header + '\n' + offer }] },
  ]
  const result = {
    status: 'external',
    date: '2027-05-16',
    external: { id: answer.id, quote },
    profile: { band: 'Nova' },
  }
  const input = conversationInput(group)
  assert.equal(input[1].body, quote)
  assert.ok(input[1].quotedHistory.includes(offer))
  const clock = new Date('2026-12-29')
  const hint = calendarHint(group, result, clock)
  assert.equal(hint.date, result.date)
  assert.equal(hint.band, 'Nova')
  assert.equal(hint.source, answer.id)
  assert.equal(hint.excerpt, quote)
  group[1].runs[0].text = 'Nur am 17.05.2027. ' + group[1].runs[0].text
  assert.equal(calendarHint(group, result, clock), undefined)
}
assert.equal(acceptance?.date, '2027-05-16')
assert.equal(acceptance?.role, 'Support')
assert.equal(acceptance?.status, 'external')
assert.equal(
  replyAcceptance([
    invite,
    { ...answer, runs: [{ text: 'Noch nichts geplant. Danke!' }] },
  ]),
  undefined,
)
assert.equal(
  replyAcceptance([
    invite,
    {
      ...answer,
      runs: [{ text: 'Ich trage es vorerst in den Kalender ein.' }],
    },
  ]),
  undefined,
)
assert.equal(
  replyAcceptance([invite, answer], { status: 'cancelled' }),
  undefined,
)
const pair = assignSides(testPair, 'venue@example.org')
assert.equal(groupLetters(pair).length, 1)
assert.equal(conversationInput(pair)[1].from, 'venue')
assert.ok(!conversationInput(pair)[1].body.includes('Zitierter'))
assert.equal(
  calendarHint(pair, null, new Date('2026-12-22')).date,
  '2027-01-09',
)
assert.equal(calendarHint(pair, { status: 'cancelled' }), undefined)
const now = new Date('2026-12-20')
assert.match(conversationInput(pair)[1].quotedHistory, /Zitierter Text/)
const accepted = [
  {
    ...pair[0],
    subject: 'Booking - Nova',
    runs: [
      { text: 'Wir nehmen den 11.12. … toll!\n' },
      {
        text: 'Wir sind Nova, ein Trio aus Köln.\nDie Termine im Jahr 2027',
        quoted: true,
      },
    ],
  },
  {
    ...pair[1],
    subject: 'AW: Booking - Nova',
    runs: [
      {
        text: '11.12 ist fix. Wenn es Probleme wg. der zweiten Band gibt, meldet euch.',
      },
    ],
  },
]
const both = {
  dateProof:{id:1,quote:'11.12.'},
  date: '2027-12-11',
  status: 'both',
  venue: { id: 2, quote: '11.12 ist fix.' },
  external: { id: 1, quote: 'Wir nehmen den 11.12.' },
}
const feedback = [
  { source: 1, date: '2027-12-11', reason: 'Schon im Kalender' },
]
const mockVerdict = async (result) =>
  judge(
    'mock',
    'test',
    accepted,
    async (_, opts) => {
      const { messages, dismissedProposals } = JSON.parse(
        JSON.parse(opts.body).input,
      )
      assert.deepEqual(dismissedProposals, feedback)
      assert.ok(messages[0].quotedHistory.includes('Nova'))
      assert.ok(!messages[0].body.includes('Nova'))
      return {
        ok: true,
        json: async () => ({ status:'completed',output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: JSON.stringify(result) }],
            },
          ],
        }),
      }
    },
    '',
    [],
    feedback,
  )
const profile = quotedProfile(accepted)
assert.equal(profile.band, 'Nova')
const v = await mockVerdict({ ...both, band: 'Nova', profile })
assert.equal(v.profile.quote, profile.quote)
assert.equal((await mockVerdict({ ...both, external: profile })).status, 'open')
const proposal = calendarHint(accepted, v, now)
assert.equal(proposal.date, '2027-12-11')
assert.equal(proposal.band, 'Nova')
assert.equal(proposal.email, pair[0].email)
assert.equal(proposal.inferred, false)
assert.match(proposal.caution.quote, /zweiten Band/)
const conditional = await mockVerdict({
  ...both,
  status: 'open',
  reservation: {
    id: 2,
    quote: 'Wenn es Probleme mit der zweiten Band gibt, meldet euch.',
  },
})
assert.equal(calendarHint(accepted, conditional, now).caution.id, 2)
assert.equal(
  (await mockVerdict({ ...both, reservation: { id: 1, quote: 'erfunden' } }))
    .reservation,
  undefined,
)
assert.equal(
  calendarHint(
    [
      {
        ...accepted[1],
        runs: [{ text: 'Der Termin am 11.12.2027 ist abgesagt.' }],
      },
    ],
    both,
    now,
  ),
  undefined,
)
assert.equal(
  calendarHint(accepted, { ...both, date: '2027-12-10' }, now),
  undefined,
)
assert.equal(
  calendarHint(accepted, { ...both, date: '2026-12-11' }, now),
  undefined,
)
assert.equal(
  calendarHint(accepted, { ...both, date: '2027-02-31' }, now),
  undefined,
)
assert.equal(
  calendarHint(
    [
      accepted[0],
      {
        ...accepted[1],
        runs: [
          {
            text: '11.12 ist fix. Wenn es Probleme mit der Band gibt, müssen wir den Termin verschieben.',
          },
        ],
      },
    ],
    both,
    now,
  ).caution.id,
  2,
)
const big = conversationInput(
  Array.from({ length: 15 }, (_, id) => ({
    ...pair[0],
    id,
    runs: [{ text: 'a'.repeat(5000) + '\nFrom: User\n' + 'b'.repeat(6000) }],
  })),
)
assert.ok(big.some((m) => m.quotedHistory))
assert.ok(
  big.length <= 10 &&
    big.reduce(
      (n, m) => n + m.body.length + (m.quotedHistory || '').length,
      0,
    ) <= 12000,
)

assert.equal(calendarHint(pair, { status: 'open' }, now), undefined)
assert.equal(
  calendarHint(
    [
      ...pair,
      { ...pair[1], id: 3, runs: [{ text: 'Muss den Tag nochmal prüfen.' }] },
    ],
    undefined,
    now,
  ),
  undefined,
)
assert.equal(
  calendarHint(
    [
      {
        ...pair[1],
        runs: [{ text: 'Wenn es passt, ist der 10.02.2027 fix.' }],
      },
    ],
    undefined,
    now,
  ).caution.id,
  2,
)
assert.equal(
  artistFor(
    [
      { id: 0, group: 0, email: 'p@example.org' },
      { id: 1, group: 1, email: 'p@example.org' },
    ],
    'p@example.org',
  ),
  undefined,
)
assert.equal(
  readText(
    '<script>alert(1)</script><a href="javascript:alert(1)">X</a><img src="https://invalid.example">',
  ).filter((x) => x.url).length,
  0,
)
const png = readFileSync('src-tauri/icons/icon.png')
const id = randomUUID()
const proposed = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
const revised = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10)
const source = Buffer.from(
  [
    'From: Sam <sam@example.org>',
    'To: venue@example.org',
    'Subject: Booking: Nova ' + id.slice(0, 5),
    'Message-ID: <' + id + '@example.org>',
    'Date: ' + new Date().toUTCString(),
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary=TEST',
    '',
    '--TEST',
    'Content-Type: text/html; charset=utf-8',
    '',
    '<div>Hallo!</div><p>Wir sind Nova aus Köln. Der Termin am ' +
      proposed.split('-').reverse().join('.') +
      ' ist fix.</p><p><a href="https://open.spotify.com/artist/sample">Spotify</a> · <a href="https://instagram.com/test">Instagram</a> · <a href="https://www.youtube.com/watch?v=abc">Live performance</a></p><p>On Sat 12 Dec 2026 at 12:00, Alex wrote:</p><p>Erste Frage</p>',
    '--TEST',
    'Content-Type: image/png; name=Promo.png',
    'Content-Disposition: inline; filename=Promo.png',
    'Content-Transfer-Encoding: base64',
    '',
    png.toString('base64'),
    '--TEST',
    'Content-Type: application/pdf',
    'Content-Disposition: attachment; filename=Kit.pdf',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from('%PDF-1.4\n%%EOF').toString('base64'),
    '--TEST--',
    '',
  ].join('\r\n'),
)
const nested = await decode(
  Buffer.from(
    'Content-Type: multipart/alternative; boundary=OUT\r\n\r\n--OUT\r\n' +
      source
        .toString()
        .replace(
          '--TEST--',
          '--TEST\r\nContent-Type: text/html\r\n\r\n<p>Vielen Dank</p>\r\n--TEST--',
        ) +
      '--OUT--\r\n',
  ),
)
assert.equal(nested.detail.files.at(-1).name, 'ATT00001.htm')
assert.match(nested.detail.files.at(-1).bytes.toString(), /Vielen Dank/)
const m = await decode(source)
assert.equal(m.detail.files.length, 2)
assert.ok(m.detail.files[0].image)
assert.equal(m.detail.runs.filter((r) => r.url).length, 3)
const { browser, page: p } = await launch()
const root = 'http://127.0.0.1:4897'
const click = (name) =>
  p.getByRole('button', { name, exact: true }).first().click()
const shot = async (n) => {
  await p.waitForTimeout(450)
  await p.screenshot({ path: 'test-results/v5-' + n + '.png' })
}
p.setDefaultTimeout(7500)
try {
  await p.setViewportSize({ width: 1400, height: 840 })
  await p.addInitScript(() => {
    window.updates = []
    window.__BUCKO_INBOX__ = async (update) => {
      window.updates.push(update)
    }
  })
  await p.goto(root)
  await p.getByLabel('Benutzername').fill(process.env.BUCKO_USER)
  await p
    .getByLabel('Passwort', { exact: true })
    .fill(process.env.BUCKO_PASSWORD)
  await click('Anmelden')
  await p.locator('.listtitle').waitFor()
  const result = await p.evaluate(
    async (source) =>
      (
        await fetch('/api/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source }),
        })
      ).status,
    source.toString('base64'),
  )
  assert.equal(result, 200)
  await p
    .locator('.row')
    .filter({ hasText: id.slice(0, 5) })
    .first()
    .click()
  await p.locator('.imageStrip img').first().waitFor()
  assert.equal(await p.locator('.smartLink').count(), 3)
  const image = await p.locator('.imageStrip img').first().getAttribute('src')
  assert.equal((await fetch(root + image)).status, 401)
  assert.ok((await (await p.request.get(root + image)).body()).equals(png))
  const pdf = await p.request.get(
    root + (await p.locator('.downloads a').first().getAttribute('href')),
  )
  assert.match(pdf.headers()['content-disposition'], /attachment/)
  assert.equal(await pdf.text(), '%PDF-1.4\n%%EOF')
  await shot('reader')
  const actions = p.locator('.reader .threadActions')
  await actions.getByRole('button', { name: 'Diese Mail weiterleiten' }).click()
  assert.match(await p.locator('#subject').inputValue(), /^Fwd: Booking: Nova/)
  assert.match(await p.locator('.writeBody').innerText(), /Wir sind Nova/)
  await click('Schließen')
  await actions
    .getByRole('button', { name: 'Auf diese Mail antworten' })
    .click()
  assert.equal(await p.locator('#to').inputValue(), 'sam@example.org')
  await click('Schließen')
  const proposalButton = p.locator('.reader .proposalBtn').first()
  await proposalButton.click()
  await click('Vorschlag verwerfen')
  const dismissForm = p.locator('.proposalDismiss')
  await dismissForm.locator('textarea').fill('Bereits anderweitig geplant')
  await shot('dismiss')
  await dismissForm
    .getByRole('button', { name: 'Verwerfen', exact: true })
    .click()
  await p.locator('.dismissedProposals').waitFor()
  await p.reload()
  await p
    .locator('.row')
    .filter({ hasText: id.slice(0, 5) })
    .first()
    .click()
  const dismissed = p.locator('.reader .dismissedProposals')
  await dismissed.locator('summary').click()
  assert.match(await dismissed.innerText(), /Bereits anderweitig geplant/)
  assert.equal(await proposalButton.count(), 0)
  await click('Kalender')
  assert.equal(await p.locator('.proposalMenu').count(), 0)
  await p.locator('header nav button').first().click()
  await p
    .locator('.row')
    .filter({ hasText: id.slice(0, 5) })
    .first()
    .click()
  await dismissed.locator('summary').click()
  await dismissed.getByRole('button', { name: 'Rückgängig' }).click()
  await proposalButton.waitFor()
  console.log('Dismissed calendar suggestion, persistence and restore verified')
  await p.locator('.imageStrip button').first().click()
  await click('Bild schließen')
  const card = p.locator('.conversation .mailCard').first()
  await card.hover()
  assert.equal(await card.locator('.quoteTail[open]').count(), 0)
  await card.locator('.sourceMail').click()
  await p.locator('.mailModal .quoteTail[open]').waitFor()
  await click('Mail schließen')
  const mail = p.locator('.mailRow').filter({ hasText: id.slice(0, 5) })
  await p.locator('.mailModal').waitFor({ state: 'detached' })
  await mail.hover()
  assert.equal(
    await mail
      .locator('.trashRow')
      .evaluate((b) => getComputedStyle(b).pointerEvents),
    'auto',
  )
  await mail.locator('.trashRow').click()
  await mail.waitFor({ state: 'detached' })
  const folders = p.locator('.listtitle .menu > button')
  await folders.click()
  await p.locator('.listtitle .options').getByText('Papierkorb').click()
  await mail.waitFor()
  await click('Wiederherstellen')
  await mail.waitFor({ state: 'detached' })
  await folders.click()
  await p.locator('.listtitle .options').getByText('Posteingang').click()
  await mail.waitFor()
  await mail.locator('.row').click()
  const tag = p.locator('.mailTag .menu>button')
  await tag.click()
  await p
    .locator('.mailTag .options')
    .getByText('Erledigt', { exact: true })
    .click()
  await mail.waitFor({ state: 'detached' })
  const pickFolder = async (name) => {
    await folders.click()
    await p
      .locator('.listtitle .options')
      .getByText(name, { exact: true })
      .click()
  }
  await pickFolder('Erledigt')
  await mail.waitFor()
  await mail.locator('.row').click()
  assert.match(await tag.innerText(), /Erledigt/)
  await pickFolder('Mailregeln')
  await p.locator('.mailRules select').last().selectOption('3')
  await click('Regeln speichern')
  await mail.waitFor({ state: 'detached' })
  await pickFolder('Archiv')
  await mail.waitFor()
  await mail.locator('.row').click()
  await tag.click()
  await p
    .locator('.mailTag .options')
    .getByText('Rückmeldung', { exact: true })
    .click()
  await mail.waitFor({ state: 'detached' })
  await pickFolder('Posteingang')
  await mail.waitFor()
  await mail.locator('.row').click()
  assert.match(await tag.innerText(), /Rückmeldung/)
  const newFolder = async (name) => {
    await pickFolder('Ordner')
    await p.getByLabel('Ordnername').fill(name)
    await click('Erstellen')
    await p.locator('.folderEditor').waitFor({ state: 'detached' })
  }
  await newFolder('Festivals')
  await newFolder('Sommer')
  await folders.click()
  const line = (name) => p.locator('.folderLine').filter({ hasText: name })
  await line('Sommer').dragTo(line('Festivals'))
  await p
    .locator('.folderLine [title="Posteingang / Festivals / Sommer"]')
    .waitFor()
  await shot('tree')
  await p.keyboard.press('Escape')
  const rightClick = async () => {
    await mail.locator('.row').click({ button: 'right' })
    await p.getByRole('menu', { name: 'Mailaktionen' }).waitFor()
  }
  const action = (name) =>
    p.getByRole('menuitem', { name, exact: true }).click()
  await rightClick()
  await shot('right')
  await action('Markieren')
  await mail.locator('.summary svg.lucide-star').waitFor()
  await rightClick()
  await action('Verschieben')
  await p.getByRole('menuitem', { name: 'Sommer' }).waitFor()
  await p.keyboard.press('Escape')
  await p.locator('.rowPopup').waitFor({ state: 'detached' })
  await rightClick()
  await action('Verschieben')
  await action('Sommer')
  await mail.waitFor({ state: 'detached' })
  await p.reload()
  await pickFolder('Sommer')
  await mail.waitFor()
  const counter = async (item) =>
    (await item.locator('.mailCounter').innerText()).replace(/\s/g, '')
  await folders.click()
  assert.equal(await counter(line('Sommer')), '0/1')
  assert.equal(await counter(line('Festivals')), '0/0')
  await shot('folderCounts')
  await p.keyboard.press('Escape')
  const folderInput = p.getByLabel('In diesem Ordner suchen')
  await click('Ordner durchsuchen')
  await folderInput.fill('no-matching-text-here')
  await p.getByText('Keine Treffer in diesem Ordner', { exact: true }).waitFor()
  await folderInput.fill('aus Köln')
  await p.locator('.folderSearch small').filter({ hasText: /^1$/ }).waitFor()
  await mail.waitFor()
  await p.locator('.reader .sourceCard').waitFor()
  assert.equal(await p.locator('.modal-search').count(), 0)
  await shot('folderSearch')
  await click('Filtern und sortieren')
  const option = (text) =>
    p
      .locator('.tabs .options button')
      .filter({ has: p.getByText(text, { exact: true }) })
  assert.equal(await counter(option('Rückmeldung')), '0/1')
  assert.equal(await counter(option('Absage')), '0/0')
  await shot('filterCounts')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 390, height: 770 })
  await shot('folderMobile')
  await p.setViewportSize({ width: 1400, height: 840 })
  await folderInput.press('Escape')
  await folderInput.waitFor({ state: 'detached' })
  await click('Ordner durchsuchen')
  await folderInput.fill('nonsenseFilter')
  await p.getByText('Keine Treffer in diesem Ordner', { exact: true }).waitFor()
  await pickFolder('Posteingang')
  await folderInput.waitFor({ state: 'detached' })
  await pickFolder('Sommer')
  await mail.waitFor()
  const data = await (await p.request.get(root + '/api/letters')).json()
  const parent = data.folders.find((f) => f.name === 'Festivals')
  const child = data.folders.find((f) => f.name === 'Sommer')
  assert.equal(child.parent, parent.id)
  const folderOp = (body) =>
    p.evaluate(
      async (body) =>
        (
          await fetch('/api/letters/folders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          })
        ).status,
      body,
    )
  assert.equal(await folderOp({ ...parent, parent: child.id }), 400)
  assert.equal(await folderOp({ ...child, remove: true }), 409)
  await pickFolder('Mailregeln')
  assert.match(
    await p.locator('.mailRules select').first().innerText(),
    /Festivals \/ Sommer/,
  )
  await click('Abbrechen')
  await rightClick()
  await action('Verschieben')
  await action('Posteingang')
  await mail.waitFor({ state: 'detached' })
  await pickFolder('Posteingang')
  await mail.waitFor()
  await click('Einstellungen')
  const workspace = p.locator('.prefs')
  await workspace.waitFor()
  const dimensions = () =>
    workspace.evaluate((el) => [el.offsetWidth, el.offsetHeight])
  const profileSize = await dimensions()
  await click('E-Mail · IMAP')
  assert.deepEqual(await dimensions(), profileSize)
  await p.getByLabel('IMAP-Benutzer').waitFor()
  await click('KI & Routinen')
  assert.deepEqual(await dimensions(), profileSize)
  const memory = p.locator('.memory textarea')
  assert.equal(await p.locator('.promptRule').count(), 0)
  await click('KI-Regel hinzufügen')
  const rule = p.getByLabel('Regel 1', { exact: true })
  await rule.fill(prompt)
  await shot('prefs')
  await p.setViewportSize({ width: 390, height: 770 })
  await shot('prefsMobile')
  assert(
    await p
      .locator('.prefBody')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  )
  await p.setViewportSize({ width: 1400, height: 840 })
  await memory.fill('Kleine Bühne im Testclub')
  await click('Einstellungen speichern')
  await p.getByText('Einstellungen gespeichert.').waitFor()
  await p.reload()
  await click('Einstellungen')
  await click('KI & Routinen')
  assert.equal(await memory.inputValue(), 'Kleine Bühne im Testclub')
  assert.equal(await rule.inputValue(), prompt)
  await p.locator('.promptRule input').uncheck()
  await click('Einstellungen speichern')
  await p.getByText('Einstellungen gespeichert.').waitFor()
  assert.equal(
    (await (await p.request.get(root + '/api/workspace')).json()).config
      .promptRules[0].enabled,
    false,
  )
  await click('Regel 1 löschen')
  const remove = p.waitForResponse((r) => r.url().endsWith('/api/settings'))
  await click('Einstellungen speichern')
  assert.equal((await remove).status(), 200)
  await click('Schließen')
  if (process.env.BUCKO_MOCK_WEB) {
    await p.route('**/api/check-key', (r) =>
      r.fulfill({ json: { status: 'ok' } }),
    )
    await click('Einstellungen')
    await click('KI & Routinen')
    await p.getByPlaceholder('Optional').fill('mock')
    await click('Einstellungen speichern')
    await p.getByText('Einstellungen gespeichert.').waitFor()
    await click('Schließen')
  }
  await click('Artists')
  await click('Band anlegen')
  await p.getByLabel('Bandname', { exact: true }).fill('Nova')
  await p.getByLabel('E-Mail für Zuordnung').fill('sam@example.org')
  if (process.env.BUCKO_MOCK_WEB) {
    assert(await p.locator('.researchChoice input').isChecked())
    await p.getByLabel('Öffentliche Website').fill('https://nova.example/')
  }
  await click('Band speichern')
  const portrait = p
    .locator('.gallery .coverWrap')
    .filter({ hasText: 'Nova' })
    .last()
  await portrait.hover()
  await portrait.locator('input').setInputFiles('src-tauri/icons/icon.png')
  await portrait.locator('img[src*="/covers/"]').waitFor()
  await portrait.locator('.portrait').click()
  await p.locator('.bandLinks').waitFor()
  await click('Quellen & Zuordnung')
  await p.locator('.research .sourceMail').first().click()
  await p.locator('.mailModal .richMail').waitFor()
  await click('Mail schließen')
  if (process.env.BUCKO_MOCK_WEB) {
    await p
      .locator('.research')
      .getByText('Profil ergänzt')
      .waitFor({ timeout: 11000 })
    assert.match(
      await p.locator('.profile .cityEdit button').innerText(),
      /Berlin/,
    )
    assert.doesNotMatch(
      await p.locator('.research').innerText(),
      /Falsch|Fremd/,
    )
    assert.doesNotMatch(
      await p.locator('.research').innerText(),
      /API-Kosten|Zuordnung prüfen/,
    )
    await shot('research')
    const resultFor = (url) =>
      p.locator('.finding').filter({ has: p.locator('a[href="' + url + '"]') })
    const link = 'https://nova.bandcamp.com/'
    const unknown = 'https://unknown.example/'
    await resultFor(link).getByText('Zuordnen', { exact: true }).click()
    await p.locator('.bandLinks a[href="' + link + '"]').waitFor()
    await resultFor(unknown).getByText('Verwerfen', { exact: true }).click()
    await p.locator('.reviewedSources summary').click()
    await resultFor(unknown).getByText('Rückgängig').click()
    await resultFor(unknown).getByText('Verwerfen').click()
    await p.locator('.mainWebsite a[href="https://nova.example/"]').waitFor()
    await shot('reviews')
  }
  await p.locator('.artistSources .windowClose').first().click()
  await p.locator('.profileStatus').click()
  await p.locator('.statusOptions').getByText('Zugesagt').click()
  await click('Abbrechen')
  await p.locator('.statusOptions').waitFor({ state: 'detached' })
  assert.equal(await p.locator('.profileStatus').innerText(), 'Neu')
  await p.locator('.profile .cityEdit button').click()
  const city = p.getByLabel('Herkunftsort')
  await city.fill('Dresden')
  await city.press('Enter')
  await p
    .locator('.profile .cityEdit button')
    .filter({ hasText: 'Dresden' })
    .waitFor()
  await p.locator('.profile .cityEdit button').click()
  await city.fill('Leipzig')
  await city.press('Escape')
  await p
    .locator('.profile .cityEdit button')
    .filter({ hasText: 'Dresden' })
    .waitFor()
  const title = p.locator('.profile .bandNameEdit button')
  const nameInput = p.getByLabel('Bandname', { exact: true })
  await title.click()
  await nameInput.fill('Discard')
  await nameInput.press('Escape')
  assert.equal(await title.innerText(), 'Nova')
  await title.click()
  await nameInput.fill('Nova Live')
  await nameInput.press('Enter')
  assert.equal(await title.innerText(), 'Nova Live')
  await title.click()
  await nameInput.fill('Nova')
  await p.locator('.profile .kit').click({ position: { x: 4, y: 4 } })
  assert.equal(await title.innerText(), 'Nova')
  await shot('profile')
  const modal = p.locator('.modal-artist')
  const frame = await modal.locator('.MuiDialog-paper').boundingBox()
  const cover = await modal.locator('.coverWrap').boundingBox()
  assert.ok(
    Math.abs(frame.x - cover.x) < 1.5 &&
      Math.abs(frame.x + frame.width - cover.x - cover.width) < 1.5,
    JSON.stringify({ frame, cover }),
  )
  await click('Schließen')
  await click('Kalender')
  await click('Termin planen')
  assert.match(await p.locator('select').first().innerText(), /Nova/)
  await click('Abbrechen')
  await p.locator('.proposalMenu').click()
  await p.locator('.proposalBtn').first().click()
  const date = p.locator('input[type=date]')
  assert.equal(await date.inputValue(), proposed)
  assert.equal(await p.locator('select option:checked').innerText(), 'Nova')
  await date.fill(revised)
  await click('Zum Mailverlauf')
  await p.locator('.mailModal .sourceCard .richMail').waitFor()
  await shot('proof')
  await click('Mail schließen')
  assert.equal(await date.inputValue(), revised)
  const sync = p.waitForResponse(
    (r) =>
      r.url().endsWith('/api/workspace') && r.request().method() === 'POST',
  )
  await click('Als Option speichern')
  assert.equal((await sync).status(), 200)
  const { state } = await (await p.request.get(root + '/api/workspace')).json()
  const slot = state.events.find((e) => e.sourceMail)
  assert.equal(slot.date, revised)
  assert.equal(slot.kind, 1)
  assert.equal(state.artists[slot.band].name, 'Nova')
  assert.equal(state.artists[slot.band].city, 'Dresden')
  if (process.env.BUCKO_MOCK_WEB)
    assert(state.artists[slot.band].bandTags.includes('Rock'))
  assert.equal(await p.locator('.proposalMenu').count(), 0)
  await p
    .locator('.calendar .event')
    .filter({ hasText: 'Nova' })
    .first()
    .click()
  await click('Zum Mailverlauf')
  await p.locator('.mailModal .sourceCard .richMail').waitFor()
  await click('Mail schließen')
  await click('Abbrechen')
  await click('Artists')
  const lookup = p.getByPlaceholder('Band, Genre oder Stadt')
  await lookup.fill('Nova')
  await click('Listenansicht')
  assert.equal(await lookup.inputValue(), 'Nova')
  const artistRow = p
    .locator('.artistSummary')
    .filter({ hasText: 'Nova' })
    .last()
  await artistRow.waitFor()
  await click('Suchtext löschen')
  assert.equal(await lookup.inputValue(), '')
  assert(await lookup.evaluate((el) => el === document.activeElement))
  await shot('artistRows')
  await p.reload()
  await click('Artists')
  await artistRow.waitFor()
  await p.setViewportSize({ width: 390, height: 770 })
  await shot('artistRowsMobile')
  for (const stars of await p.locator('.artistList .rating').all()) {
    const box = await stars.boundingBox()
    assert(box && box.x >= 0 && box.x + box.width <= 390)
  }
  await p.setViewportSize({ width: 1400, height: 840 })
  await click('Galerieansicht')
  await portrait.locator('.portrait').click()
  const addressLink = p.locator('.bandContact a[href="mailto:sam@example.org"]')
  await p.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    }),
  )
  await addressLink.click({ button: 'right' })
  assert.equal(await p.evaluate(() => window.copied), 'sam@example.org')
  await addressLink.click()
  assert.equal(await p.locator('#to').inputValue(), 'sam@example.org')
  const calendarInfo = p.locator('.composeCalendar')
  assert.match(await calendarInfo.innerText(), /Option/)
  assert.equal(
    await calendarInfo.locator('time').getAttribute('datetime'),
    revised,
  )
  assert.equal(await p.locator('.writeBody').innerText(), '')
  await shot('composeOption')
  const editor = p.locator('.writeBody')
  const picker = p.locator('.bandInsert')
  await editor.fill('Liebe Band')
  await editor.press('End')
  await editor.pressSequentially(' ')
  assert.equal(
    await p.getByRole('button', { name: 'Kontext einfügen' }).count(),
    0,
  )
  await editor.pressSequentially('/nova')
  await picker.getByRole('option').first().click()
  await picker.getByText('E-Mail', { exact: true }).click()
  assert.match(await editor.innerText(), /Liebe Band\s+sam@example.org/)
  await editor.locator('a[href="mailto:sam@example.org"]').waitFor()
  await editor.fill('Kontakt und mehr')
  await editor.press('Home')
  for (let n = 0; n < 8; n++) await editor.press('ArrowRight')
  await editor.pressSequentially('/nova')
  await picker.getByRole('option').first().waitFor()
  await editor.press('Enter')
  await picker.getByText('E-Mail', { exact: true }).waitFor()
  await shot('bandInsert')
  await editor.press('Enter')
  assert.equal(
    (await editor.innerText()).replaceAll('\u00a0', ' '),
    'Kontakt sam@example.org und mehr',
  )
  await editor.locator('a[href="mailto:sam@example.org"]').waitFor()
  await editor.press('End')
  await editor.pressSequentially(' /nova')
  await picker.getByRole('option').first().click()
  await picker.getByText('YouTube', { exact: true }).first().click()
  assert.match(
    await editor.innerText(),
    /mehr\s+https:\/\/www.youtube.com\/watch\?v=abc/,
  )
  assert.equal(await p.locator('#to').inputValue(), 'sam@example.org')
  await editor.pressSequentially(' /nova')
  await editor.press('Enter')
  await picker.getByText('Alles zusammen', { exact: true }).click()
  assert.match(
    await editor.innerText(),
    /Nova\s+sam@example.org[\s\S]+youtube\.com/,
  )
  await editor.locator('a[href*="youtube.com"]').first().waitFor()
  await editor.pressSequentially(' https://example.org/')
  assert.equal(await picker.count(), 0)
  await editor.pressSequentially(' /nova')
  await editor.press('Escape')
  await picker.waitFor({ state: 'detached' })
  await editor.waitFor()
  console.log('Band inserts via keyboard, pointer, literal URLs and Escape OK')
  await click('Schließen')
  await portrait.locator('.portrait').click()
  if (process.env.BUCKO_MOCK_WEB) {
    assert.equal(state.artists[slot.band].researchDecisions.length, 2)
    await p.locator('.bandLinks a[href="https://nova.bandcamp.com/"]').waitFor()
  }
  await click('Kontakt bearbeiten')
  const person = p.getByLabel('Ansprechperson', { exact: true })
  const address = p
    .getByLabel('E-Mail', { exact: true })
    .and(p.locator('.contactEdit input'))
  const options = p.getByRole('listbox', { name: 'Kontakte und Mails' })
  await person.fill('')
  await address.fill('')
  await address.press('/')
  await options.getByText('sam@example.org', { exact: true }).first().waitFor()
  await address.pressSequentially('nova')
  await shot('contactSlash')
  await address.press('Enter')
  assert.equal(await address.inputValue(), 'sam@example.org')
  assert.equal(await person.inputValue(), 'Sam')
  const original = await person.inputValue()
  await person.press('/')
  await person.press('Escape')
  assert.equal(await person.inputValue(), original)
  await address.fill('changed@example.org')
  await person.fill('/sam')
  await options.getByText('sam@example.org', { exact: true }).first().click()
  assert.equal(await address.inputValue(), 'changed@example.org')
  assert.ok(!(await person.inputValue()).startsWith('/'))
  console.log(
    'Slash lookup in both profile fields, cancel and preserved address OK',
  )
  await person.fill('Jules')
  await shot('editContact')
  await click('Kontakt speichern')
  await p.locator('.bandContact').filter({ hasText: 'Jules' }).waitFor()
  await click('Nachricht schreiben')
  assert.equal(await p.locator('#to').inputValue(), 'changed@example.org')
  await click('Schließen')
  await portrait.locator('.portrait').click()
  await modal.locator('.removeBand').click()
  await p
    .locator('.slotDecision')
    .getByRole('button', { name: 'Abbrechen' })
    .click()
  await p.locator('.slotDecision').waitFor({ state: 'detached' })
  await modal.locator('.removeBand').click()
  const savedRemoval = p.waitForResponse(
    (r) =>
      r.url().endsWith('/api/workspace') && r.request().method() === 'POST',
  )
  await p.locator('.slotDecision .removeSlot').click()
  assert.equal((await savedRemoval).status(), 200)
  await p.reload()
  await click('Artists')
  await click('Gelöschte Bands')
  assert.equal(await portrait.count(), 0)
  const after = (await (await p.request.get(root + '/api/workspace')).json())
    .state
  assert.deepEqual(after.events, state.events)
  assert.equal(after.artists[slot.band].deleted, true)
  const restored = p.waitForResponse(
    (r) =>
      r.url().endsWith('/api/workspace') && r.request().method() === 'POST',
  )
  await click('Wiederherstellen')
  await portrait.waitFor()
  assert.equal((await restored).status(), 200)
  // Three new messages, two conversations. Keep the reader after removing a row.
  const importReply = async (suffix, parent = '') => {
    const source = Buffer.from(
      [
        'From: X <read@example.org>',
        'To: venue@example.org',
        'Subject: ' +
          (parent ? 'Re: ' : '') +
          'Read check ' +
          (parent || suffix),
        'Message-ID: <read-' + suffix + '@example.org>',
        ...(parent ? ['In-Reply-To: <read-' + parent + '@example.org>'] : []),
        'Date: ' + new Date().toUTCString(),
        '',
        'Sample ' + suffix,
      ].join('\r\n'),
    ).toString('base64')
    assert.equal(
      (
        await p.request.post(root + '/api/import', {
          headers: { Origin: root },
          data: { source },
        })
      ).status(),
      200,
    )
  }
  await click('Einstellungen')
  const alerts = p.locator('.desktopPrefs input').first()
  assert.equal(await alerts.isChecked(), false)
  await alerts.check()
  await p.locator('.desktopPrefs input').last().check()
  await shot('desktopPrefs')
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => window.updates.at(-1)?.tray)
  await importReply('alpha')
  await p.waitForFunction(() =>
    window.updates.some((u) => u.subject === 'Read check alpha'),
  )
  assert.equal(
    await p.evaluate(
      () =>
        window.updates.filter((u) => u.subject === 'Read check alpha').length,
    ),
    1,
  )
  await importReply('beta', 'alpha')
  await importReply('gamma')
  const rows = await (
    await p.request.get(root + '/api/review?folder=0&tab=1')
  ).json()
  const firstInThread = rows.find(
    (x) => x.message.subject === 'Read check alpha',
  )
  assert.equal(
    (
      await p.request.post(root + '/api/review', {
        headers: { Origin: root },
        data: { action: 'accept', id: firstInThread.id, name: 'Read check' },
      })
    ).status(),
    200,
  )
  await p.reload()
  const checkRows = p.locator('.mailRow').filter({ hasText: 'Read check' })
  const badge = p.locator('header nav b').first()
  await click('Ungelesen')
  const alpha = checkRows.filter({ hasText: 'alpha' })
  await alpha.locator('.threadBadge').waitFor()
  assert.equal(await checkRows.count(), 2)
  const before = Number(await badge.innerText())
  assert.ok(before >= 2)
  await p.waitForFunction((n) => window.updates.at(-1)?.count === n, before)
  assert.ok(
    await p.evaluate(
      () => window.updates.at(-1).tray && !window.updates.some((u) => u.sender),
    ),
  )

  const inboxCount = async () => {
    await folders.click()
    const pair = (await counter(line('Posteingang'))).split('/').map(Number)
    await p.keyboard.press('Escape')
    return pair
  }
  const totals = await inboxCount()
  assert.equal(totals[0], before)
  const persisted = p.waitForResponse(
    (r) =>
      r.url().endsWith('/api/workspace') && r.request().method() === 'POST',
  )
  await alpha.locator('.row').click()
  await alpha.waitFor({ state: 'detached' })
  await p
    .locator('.reader h1')
    .filter({ hasText: 'Read check alpha' })
    .waitFor()
  assert.equal(Number(await badge.innerText()), before - 1)
  assert.equal((await persisted).status(), 200)
  assert.deepEqual(await inboxCount(), [before - 1, totals[1]])
  await p.waitForFunction((n) => window.updates.at(-1)?.count === n, before - 1)
  assert.equal(
    await p.evaluate(() => window.updates.some((u) => u.sender)),
    false,
  )
  console.log(
    'Desktop alerts only on new arrivals, taskbar count and tray setting verified',
  )
  await checkRows.locator('.row').click()
  await checkRows.waitFor({ state: 'detached' })
  await p
    .locator('.reader h1')
    .filter({ hasText: 'Read check gamma' })
    .waitFor()
  assert.equal(Number((await badge.allTextContents())[0] || 0), before - 2)
  await p.reload()
  await alpha.waitFor()
  await click('Ungelesen')
  await checkRows.waitFor({ state: 'detached' })
  await click('Alle')
  await alpha.locator('.row').click({ button: 'right' })
  await action('Als ungelesen markieren')
  await alpha.locator('.unread').waitFor()
  await click('Ungelesen')
  await alpha.locator('.row').click()
  await alpha.waitFor({ state: 'detached' })
  console.log(
    'Unread conversation count, retained reader, persisted read/unread verified',
  )
  if (process.env.BUCKO_MOCK_WEB) {
    const stamp = proposed.split('-').reverse().join('.')
    const body = Buffer.from(
      [
        'From: X <changed@example.org>',
        'To: venue@example.org',
        'Subject: Booking: Nova check',
        'Date: ' + new Date().toUTCString(),
        'Message-ID: <test-conditional@example.org>',
        '',
        'Der Termin am ' +
          stamp +
          ' ist fix. Falls es Probleme mit der zweiten Band gibt, bitte melden.',
        'From: Office',
        'Sent: Monday',
        'Nova plays Ambient',
      ].join('\r\n'),
    ).toString('base64')
    assert.equal(
      (
        await p.request.post(root + '/api/import', {
          headers: { Origin: root },
          data: { source: body },
        })
      ).status(),
      200,
    )
    await p.reload()
    const warning = p.locator('.mailRow').filter({ hasText: 'Nova check' })
    await warning.locator('.mailDate[data-tone=warning]').waitFor()
    await warning.locator('.row').click()
    await p.locator('.reader .proposalBtn.cautious').waitFor()
    await shot('checks')
    await click('Band im Verlauf prüfen')
    await p.getByLabel('Hinweis (optional)').fill('Falscher Act')
    await click('Prüfen')
    await p.getByText(/Keine eindeutige Band gefunden/).waitFor()
    await p.getByLabel('Hinweis (optional)').fill('Im Zitat suchen')
    await click('Prüfen')
    await p.locator('.bandFind').waitFor()
    assert.doesNotMatch(
      await p.locator('.bandFind').innerText(),
      /Unbelegt|Fake/,
    )
    await shot('checkResult')
    await p.locator('.bandFind .sourceMail').click()
    await p.locator('.mailModal .quoteTail[open]').waitFor()
    await click('Mail schließen')
    assert.equal(
      await p.locator('.checkForm select').inputValue(),
      String(slot.band),
    )
    await p.locator('.checkForm select').selectOption('-1')
    await click('Weiter zur Band')
    assert.equal(
      await p.getByLabel('Bandname', { exact: true }).inputValue(),
      'Nova',
    )
    assert.equal(
      await p.getByLabel('Genres', { exact: true }).inputValue(),
      'Ambient',
    )
    await click('Abbrechen')
    await click('Band im Verlauf prüfen')
    await click('Prüfen')
    await p.locator('.bandFind').waitFor()
    const saved = p.waitForResponse(
      (r) =>
        r.url().endsWith('/api/workspace') && r.request().method() === 'POST',
    )
    await click('Profil ergänzen')
    assert.equal((await saved).status(), 200)
    const stored = await (await p.request.get(root + '/api/workspace')).json()
    assert.equal(stored.state.artists[slot.band].city, 'Dresden')
    assert.ok(stored.state.artists[slot.band].bandTags.includes('Ambient'))
    await p.locator('.reader .proposalBtn.cautious').click()
    await p
      .locator('.calendarCaution')
      .filter({ hasText: 'zweiten Band' })
      .waitFor()
    await shot('caution')
    await click('Trotzdem als Option speichern')
    await warning.locator('.mailDate[data-tone=saved]').waitFor()
    assert.equal(await p.locator('.reader .proposalBtn').count(), 0)
    console.log(
      'Conditional proposal, mail date badge and grounded band check verified',
    )
  }
  console.log(
    'Private media, external links, threads, proposed year, upload and manual artist verified',
  )
} finally {
  await browser.close()
}

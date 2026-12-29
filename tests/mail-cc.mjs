import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decode } from '../server/organize.mjs'
import { visibleCc } from '../src/mailCc.ts'
import { launch } from './browser.mjs'

const own = 'club@example.org'
const cc = 'team@example.org'
const parsed = await decode(
  Buffer.from(
    [
      'From: Leo Berg <leo@example.org>',
      'To: Booking <club@example.org>',
      'Cc: Mira Hansen <TEAM@example.org>, tech@example.org',
      'Bcc: Hidden <hidden@example.org>',
      'Subject: Re: Konzert',
      '',
      'Der Termin passt uns gut.',
    ].join('\r\n'),
  ),
)
const stamp = new Date().toISOString()
const latest = {
  ...parsed,
  ...parsed.detail,
  id: 3,
  inbound: 3,
  sent: false,
  stamp,
  preview: parsed.body,
  links: [],
}
assert.deepEqual(latest.ccNames, { [cc]: 'Mira Hansen' })
assert.deepEqual(visibleCc(latest, { messages: [latest] }, own), [
  { email: cc, name: 'Mira Hansen' },
  { email: 'tech@example.org', name: 'tech@example.org' },
])
const sent = {
  ...latest,
  id: 2,
  inbound: undefined,
  sent: true,
  email: own,
  sender: 'Club',
  to: cc,
  toList: [cc],
  recipientName: 'Mira Hansen',
  ccNames: undefined,
  ccList: [latest.email],
}
// Old headers have no Cc names. Only the displayed mail determines membership.
latest.ccNames = undefined
latest.ccList = [cc, cc.toUpperCase(), own, latest.email]
const thread = { id: 2, messages: [sent, latest], tag: 'reply', folder: 0 }
assert.deepEqual(visibleCc(latest, thread, own), [
  { email: cc, name: 'Mira Hansen' },
])
assert.deepEqual(visibleCc(sent, thread, own, latest.email), [])
assert.deepEqual(
  visibleCc({ ...latest, ccList: [], otherRecipients: [cc] }, thread, own),
  [],
)
assert.deepEqual(
  visibleCc({ ...latest, toList: [cc], to: cc }, thread, own),
  [],
)

const { browser, page } = await launch()
try {
  page.setDefaultTimeout(5000)
  const html = readFileSync('dist/index.html', 'utf8').replace(
    '<head>',
    '<head><meta name="bucko-mode" content="live">',
  )
  const entry = {
    id: 3,
    message: { ...parsed, received: stamp },
    received_at: stamp,
    analysis: { type: 'reply', genres: [], dates: [], source: 'KI' },
  }
  const config = {
    user: own,
    version: 1,
    edition: 1,
    activity: {},
    count: 1,
    unreadIds: [],
    mailIndex: [[3, false, false, 'reply']],
  }
  const routes = {
    session: { active: true },
    workspace: {
      revision: 1,
      config,
      state: { artists: [], drafts: [], events: [] },
    },
    activity: { version: 1 },
    letters: {
      threads: [thread],
      covers: {},
      webCovers: {},
      rules: {},
      folders: [],
    },
    review: [entry],
    'letters/2': thread.messages.map(({ id, runs }) => ({ id, runs })),
  }
  await page.route('**/*', (r) => {
    const path = new URL(r.request().url()).pathname
    return path === '/'
      ? r.fulfill({ contentType: 'text/html', body: html })
      : r.fulfill({ json: routes[path.slice(5)] ?? [] })
  })
  await page.goto('http://127.0.0.1:4897/')
  const label = page.locator('.mailRow .mailCc bdi')
  assert.equal(await label.innerText(), 'Mira Hansen')
  await page.locator('.rows').screenshot({ path: 'test-results/mail-cc.png' })
  const toggle = page.locator('.inspectorToggle')
  const panel = page.locator('#mail-inspector .assistantSummary')
  const reader = page.locator('.reader')
  const readerWidth = () => reader.evaluate((el) => el.clientWidth)
  await page.locator('.mailRow').first().click()
  await panel.waitFor()
  const before = await readerWidth()
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert(await panel.isHidden())
  assert((await readerWidth()) >= before + 280)
  await page.reload()
  await toggle.waitFor()
  assert(await panel.isHidden())
  await toggle.press('Enter')
  await panel.waitFor()
  assert.equal(await readerWidth(), before)
  await page.setViewportSize({ width: 1050, height: 800 })
  assert(await toggle.isHidden())
  assert(await panel.isHidden())
  await page.setViewportSize({ width: 1051, height: 800 })
  assert(await toggle.isVisible())
  assert(await panel.isVisible())
  assert(await toggle.evaluate(el => el.getBoundingClientRect().right <= el.closest('.reader').getBoundingClientRect().right))
  latest.ccList.push('a-very-long-address-without-a-display-name@example.org')
  await page.setViewportSize({ width: 375, height: 812 })
  await page.reload()
  await label.waitFor()
  assert.ok(
    await label.evaluate(
      (el) =>
        el.scrollWidth > el.clientWidth &&
        el.getBoundingClientRect().right <= innerWidth &&
        getComputedStyle(el).textOverflow === 'ellipsis',
    ),
  )
  assert.match(
    await page.locator('.mailCc').getAttribute('title'),
    /a-very-long-address/,
  )
  console.log(
    'Cc headers, older threads, deduplication and narrow inbox verified',
  )
} finally {
  await browser.close()
}

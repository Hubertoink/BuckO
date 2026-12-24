import { launch } from './browser.mjs'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// Serve a fake signed-in workspace entirely through Playwright.
const html = readFileSync('dist/index.html', 'utf8').replace(
  '<head>',
  '<head><meta name="bucko-mode" content="live">',
)
const artists = ['Atlas', 'Zebra', 'Morgen'].map((name, id) => ({
  id,
  group: id,
  name,
  email: name.toLowerCase() + '@example.org',
  city: ['Berlin', 'Ludwigshafen am Rhein', ''][id],
  rating: [4, 1, 5][id],
  bandTags: ['Rock'],
  mailTags: [],
  dates: [],
  history: [],
  status: 0,
  sender: name,
  subject: name,
  body: '',
  note: '',
  time: '',
  folder: 0,
  receivedId: id + 1,
}))
artists[1].researchDecisions = [
  { source: 'mail:16', accepted: false, links: [], city: '', genres: [] },
  { source: 'mail:9', accepted: true, links: [], city: '', genres: [] },
]
const photo = {
  name: 'Presse.png',
  part: 0,
  image: 'image/png',
  size: 5000,
  width: 900,
  height: 600,
}
const mail = (id, inbound, extra = {}) => ({
  id,
  inbound,
  stamp: new Date(2026, 1, id).toISOString(),
  email: artists[inbound - 1]?.email || artists[1].email,
  sender: 'Booking',
  to: 'club@example.org',
  sent: false,
  subject: 'Anfrage Zebra',
  links: [],
  files: [photo],
  ...extra,
})
const threads = [
  {
    id: 9,
    messages: [mail(9, 9, { email: 'press@example.org', subject: 'Fotos' })],
  },
  { id: 10, messages: [mail(10, 10)] },
  {
    id: 11,
    messages: [
      mail(11, 2),
      mail(14, 4, {
        files: [
          photo,
          { ...photo, part: 1, name: 'logo.png' },
          { ...photo, part: 2, width: 30 },
        ],
      }),
      mail(16, 6),
    ],
  },
  {
    id: 12,
    messages: [
      mail(12, 1, { files: [], subject: 'Atlas' }),
      mail(18, undefined, {
        sent: true,
        files: Array.from({ length: 20 }, (_, part) => ({ ...photo, part })),
      }),
    ],
  },
  { id: 13, messages: [mail(13, 3, { files: [], subject: 'Morgen' })] },
  { id: 17, trashed: true, messages: [mail(17, 7)] },
]
const { browser, page: p } = await launch()
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.setDefaultTimeout(5000)
const click = (name) => p.getByRole('button', { name, exact: true }).click()
const gallery = () => p.locator('.gallery .caption strong').allTextContents()
const sort = async (label) => {
  await p.locator('.artistSort .menu > button').click()
  await click(label)
}
try {
  await p.route('https://bucko.test/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/')
      return route.fulfill({ contentType: 'text/html', body: html })
    if (path.startsWith('/api/files/'))
      return route.fulfill({ path: 'src-tauri/icons/icon.png' })
    if (path.startsWith('/api/letters/')) return route.fulfill({ json: [] })
    const responses = {
      '/api/session': { active: true },
      '/api/workspace': {
        config: {
          version: 1,
          edition: 1,
          activity: {},
          count: 0,
          mailIndex: [],
        },
        state: { artists, events: [], drafts: [] },
        revision: 1,
      },
      '/api/letters': {
        threads,
        covers: {},
        webCovers: {},
        folders: [],
        rules: {},
      },
      '/api/review': [],
      '/api/activity': { version: 1 },
    }
    return route.fulfill({
      json: responses[path] ?? { status: 'idle', local: [], web: [] },
    })
  })
  await p.goto('https://bucko.test/')
  const viewer = p.locator('.mediaViewer')
  const stage = viewer.locator('.viewerStage > img')
  const strip = viewer.getByRole('group', { name: 'Bilder der Serie' })
  const thumbs = strip.getByRole('button')
  await p.locator('.conversation .imageStrip button').last().click()
  await stage.waitFor()
  assert.equal(await thumbs.count(), 20)
  await stage.hover()
  assert.ok(await strip.evaluate((el) => el.scrollLeft > 0))
  await p.keyboard.press('ArrowRight')
  assert.equal(await strip.evaluate((el) => el.scrollLeft), 0)
  await thumbs.nth(2).click()
  assert.equal(
    await viewer.locator('a').getAttribute('href'),
    '/api/files/18/2',
  )
  await click('Bild schließen')
  await viewer.waitFor({ state: 'detached' })
  await click('Artists')
  await p.locator('.gallery .portrait').first().waitFor()
  assert.deepEqual(await gallery(), ['Zebra', 'Morgen', 'Atlas'])
  const card = p.locator('.gallery > div').filter({ hasText: 'Zebra' })
  const arrow = card.locator('.expand')
  const opacity = () => arrow.evaluate((el) => getComputedStyle(el).opacity)
  assert.equal(await opacity(), '0')
  await card.locator('.portrait').hover()
  await p.waitForTimeout(200)
  assert.equal(await opacity(), '1')
  const stars = card.locator('.rating button')
  const fills = () =>
    stars
      .locator('svg')
      .evaluateAll((nodes) =>
        nodes.map((el) => getComputedStyle(el).fill !== 'none'),
      )
  await stars.nth(2).hover()
  assert.deepEqual(await fills(), [true, true, true, false, false])
  await p.mouse.move(0, 0)
  assert.deepEqual(await fills(), [true, false, false, false, false])
  await card.locator('.portrait').click()
  await click('4 Fotos aus Mails')
  const check = async (id) => {
    const slide = [14, 11, 10, 9].indexOf(id) + 1
    assert.equal(
      await viewer.locator('.viewerControls span').innerText(),
      slide + ' / 4',
    )
    assert.equal(
      await strip.locator('[aria-current] img').getAttribute('src'),
      '/api/files/' + id + '/0/preview',
    )
    assert.equal(
      await stage.getAttribute('src'),
      '/api/files/' + id + '/0/preview',
    )
    assert.equal(
      await viewer.locator('a').getAttribute('href'),
      '/api/files/' + id + '/0',
    )
  }
  await check(14)
  assert.equal(await thumbs.count(), 4)
  const stripOpacity = () =>
    strip.evaluate((el) => getComputedStyle(el).opacity)
  await viewer.locator('.viewerHeading').hover()
  await p.waitForTimeout(220)
  assert.equal(await stripOpacity(), '0')
  await stage.hover()
  await p.waitForTimeout(220)
  assert.equal(await stripOpacity(), '1')
  await thumbs.nth(2).click()
  await check(10)
  await p.keyboard.press('ArrowLeft')
  await check(11)
  assert.ok(await thumbs.nth(1).evaluate((el) => el === document.activeElement))
  await thumbs.first().click()
  await p.keyboard.press('ArrowRight')
  await check(11)
  await click('Nächstes Bild')
  await check(10)
  await click('Nächstes Bild')
  await check(9)
  await click('Nächstes Bild')
  await check(14)
  await p.keyboard.press('Escape')
  await viewer.waitFor({ state: 'detached' })
  await p.locator('.profile').waitFor()
  await click('Schließen')
  await sort('Alphabet A–Z')
  assert.deepEqual(await gallery(), ['Atlas', 'Morgen', 'Zebra'])
  await p.locator('.portrait').first().click()
  await p.locator('.profile').waitFor()
  assert.equal(await p.locator('.profile .bandPhotos').count(), 0)
  await click('Schließen')
  await sort('Beste Bewertung')
  assert.deepEqual(await gallery(), ['Morgen', 'Atlas', 'Zebra'])
  const top = p.locator('.gallery .rating').first()
  await top.locator('button').nth(1).hover()
  assert.equal(
    await top
      .locator('svg')
      .evaluateAll(
        (nodes) =>
          nodes.filter((el) => getComputedStyle(el).fill !== 'none').length,
      ),
    2,
  )
  await click('Listenansicht')
  await sort('Stadt A–Z')
  assert.deepEqual(await p.locator('.artistSummary strong').allTextContents(), [
    'Atlas',
    'Zebra',
    'Morgen',
  ])
  await p.reload()
  await click('Artists')
  await p.locator('.artistList').waitFor()
  assert.deepEqual(await p.locator('.artistSummary strong').allTextContents(), [
    'Atlas',
    'Zebra',
    'Morgen',
  ])
  await p.setViewportSize({ width: 390, height: 800 })
  await p.locator('.artistSort .menu > button').click()
  const menu = await p.locator('.artistSort .options').boundingBox()
  assert(menu.x >= 0 && menu.x + menu.width <= 390)
  await click('Letzte Anfrage')
  await p.locator('.artistSummary').first().click()
  await p.locator('.profile .bandPhotos').waitFor()
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'test-results/artist-photos.png' })
  assert.deepEqual(errors, [])
  console.log(
    'Artist sorting, hover preview, multi-mail photos and downloads OK',
  )
} finally {
  await browser.close()
}

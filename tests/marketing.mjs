import assert from 'node:assert/strict'
import { launch } from './browser.mjs'
import { day } from '../server/mailbox.mjs'
import {
  link,
  sources,
  targets,
  researchMarketing,
  marketingService,
} from '../server/marketing.mjs'
import pg from 'pg'
const date = day(new Date(Date.now() + 7 * 86400000))
const settings = {
  enabled: true,
  website: 'https://venue.example',
  instagram: 'https://instagram.com/venue',
  facebook: 'https://www.facebook.com/venue',
}
for (const suffix of ['', '/', '/events', '/events/']) {
  const facebook = settings.facebook + suffix
  assert.equal(
    sources({ ...settings, facebook: facebook + '?ref=page' }, assert.ok)
      .facebook,
    facebook,
  )
}
for (const facebook of [
  'https://facebook.com/events/123',
  'https://facebook.com/venue/posts/123',
  'https://facebook.com.attacker.example/venue/events/',
]) {
  assert.throws(() => sources({ ...settings, facebook }, assert.ok))
}
assert.throws(() =>
  sources(
    { ...settings, instagram: settings.instagram + '/events/' },
    assert.ok,
  ),
)
const state = {
  artists: [{ name: 'Lunar' }, { name: 'Nova' }],
  events: [0, 1].map((band) => ({ band, date, kind: 2 })),
}
const nights = targets(state, {}, settings)
assert.deepEqual(nights, [
  {
    date,
    bands: ['Lunar', 'Nova'],
    missing: ['website', 'instagram', 'facebook'],
  },
])
assert.deepEqual(
  targets(
    state,
    { [date]: { website: null, facebook: { url: 'x' } } },
    settings,
  )[0].missing,
  ['instagram'],
)
assert.equal(link('javascript:alert(1)', 'website'), '')
assert.equal(link('https://instagram.com.attacker.example/', 'instagram'), '')
assert.equal(
  link('https://facebook.com/photo?fbid=233&utm_source=test', 'facebook'),
  'https://facebook.com/photo?fbid=233',
)
const quote = 'Lunar + Nova am ' + date.split('-').reverse().join('.')
const web = 'https://venue.example/live'
const ig = 'https://www.instagram.com/p/xxx/'
const results = [
  { channel: 'website', url: web },
  { channel: 'website', url: 'https://other.example/live' },
  { channel: 'website', url: web + '2', quote: 'Nova am ' + date },
  { channel: 'instagram', url: ig },
  { channel: 'facebook', url: 'https://www.facebook.com/other/posts/123' },
  {
    channel: 'facebook',
    url: 'https://www.facebook.com/venue/posts/no',
    quote: 'Nova und Lunar am 11.12.1990',
  },
  {
    channel: 'instagram',
    url: 'https://instagram.com/p/other',
    author: 'other',
  },
  { channel: 'facebook', url: 'https://www.facebook.com/venue/posts/uncited' },
].map((r) => ({ date, author: 'venue', quote, ...r }))
let queries = 0
const request = async () => {
  queries++
  return Response.json({
    status: 'completed',
    output: [
      {
        type: 'web_search_call',
        action: { sources: results.slice(0, -1).map((r) => ({ url: r.url })) },
      },
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify(results) }],
      },
    ],
  })
}
const c = { marketingSources: settings, key: 'mock' }
assert.deepEqual(await researchMarketing(c, nights, request), [
  { date, ch: 'website', url: web },
  { date, ch: 'instagram', url: ig },
])
if (process.env.PGHOST === '127.0.0.1' && process.env.PGPORT === '56439') {
  const client = new pg.Client()
  await client.connect()
  const query = (...args) => client.query(...args)
  try {
    await query(
      'create temp table bucko_settings (id int,marketing_scan jsonb);insert into bucko_settings values(1,null);create temp table bucko_workspace(id int,state jsonb);create temp table marketing(day date primary key,links jsonb)',
    )
    await query('insert into bucko_workspace values(1,$1)', [state])
    const service = marketingService({
      query,
      config: async () => c,
      changed: () => {},
      runInteractive: (f) => f(),
      request,
    })
    await service.manual({ date, channel: 'instagram', url: '' }, assert.ok)
    await Promise.all([service.scan(), service.scan()])
    assert.equal(queries, 2)
    const saved = (await service.links())[date]
    assert.deepEqual(saved, {
      website: { url: web, auto: true },
      instagram: null,
    })
    assert.equal(
      (await query('select marketing_scan from bucko_settings')).rows[0]
        .marketing_scan.added,
      1,
    )
    await service.manual(
      { date, channel: 'website', url: web + '-edit' },
      assert.ok,
    )
    assert.equal((await service.links())[date].website.auto, false)
  } finally {
    await client.end()
  }
}
const { browser, page: p } = await launch()
try {
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  p.setDefaultTimeout(4500)
  await p.setViewportSize({ width: 1420, height: 840 })
  await click('Kalender')
  const grid = p.locator('.gridScroll')
  const before = await grid.boundingBox()
  await p.locator('.event').filter({ hasText: 'Bestätigt' }).first().click()
  const panel = p.locator('.promo')
  await panel.waitFor()
  await p.waitForTimeout(360)
  assert.ok((await grid.boundingBox()).width < before.width - 300)
  await click('Website verlinken')
  await p.getByLabel('Website-Link').fill(web)
  await click('Speichern')
  assert.equal(await panel.locator('a').getAttribute('href'), web)
  await p
    .locator('.promoActive .promoScore')
    .filter({ hasText: '1/3' })
    .waitFor()
  await p.locator('.promoHead button').first().click()
  await p.locator('.dialog .windowClose').first().click()
  await panel.locator('.windowClose').click()
  await p.setViewportSize({ width: 390, height: 844 })
  await p.locator('.promoFilter').click()
  await p.locator('.promoNight').first().click()
  assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await click('Website bearbeiten')
  await click('Entfernen')
  await panel.getByText('0 von 3 Links').waitFor()
  await p.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  console.log('Marketing matching, manual overrides, calendar and mobile OK')
} finally {
  await browser.close()
}

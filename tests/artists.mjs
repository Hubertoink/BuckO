import { launch } from './browser.mjs'
import { zipSync, strToU8 } from 'fflate'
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
artists[1].dates = [
  '2027-03-18',
  '2027-03-19',
  '2027-03-20',
  '2027-04-01',
  '2027-04-02',
  '2027-04-03',
]
artists[0].dates = artists[1].dates.slice(0, 2)
artists[1].website = 'https://zebra.bandcamp.com/'
artists[0].website='https://www.atlas.example/'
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
      mail(11, 2, {
        files: [
          { ...photo, hash: 'different' },
          { ...photo, hash: 'repeated', part: 1, name: 'anderer-name.png' },
          { ...photo, hash: 'repeated', part: 2 },
        ],
        links: [
          {
            text: 'Instagram',
            url: 'https://www.instagram.com/other-act/?hl=de',
          },
          {
            text: 'Spotify',
            url: 'https://open.spotify.com/intl-de/artist/Abc123?si=1&nd=2&dlsi=3',
          },
          { text: 'Spotify', url: 'https://open.spotify.com/artist/Abc123' },
        ],
      }),
      mail(14, 4, {
        files: [
          { ...photo, hash: 'repeated' },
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
  { id: 13, messages: [mail(13, 3, {
    files: [{ ...photo, hash: 'repeated' }], subject: 'Morgen',
  })] },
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
  const uploads = []
  let selection, removed, importState={status:'idle'}
  let savedLinks
  let webCalls = 0
  const checks = []
  let running = false
  await p.route('https://bucko.test/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/workspace' && route.request().method() === 'POST') {
      savedLinks = route.request().postDataJSON().state.artists[1].profileLinks
      return route.fulfill({ json: { revision: 1 } })
    }
    if (path === '/api/research/1' && route.request().method() === 'POST') {
      const { action, scope } = route.request().postDataJSON()
      if (action === 'inspect') {
        checks.push(scope)
        if (scope === 'mail') running = true
        if (scope !== 'all')
          return route.fulfill({
            json: { progress: { state: 'done', count: 1 } },
          })
      }
      webCalls++
      return route.fulfill({ json: { status: 'queued' } })
    }
    if (path === '/')
      return route.fulfill({ contentType: 'text/html', body: html })
    if (path.startsWith('/api/files/'))
      return route.fulfill({ path: 'src-tauri/icons/icon.png' })
    if (path.startsWith('/api/letters/')) return route.fulfill({ json: [] })
    if(path==='/api/materials/0/import'){
      if(route.request().method()==='POST'){
        const data=route.request().postDataJSON()
        assert(data.allowWeb)
        if(data.prepare)importState={status:'select',ticket:'test',source:'web:https://atlas.example/epk',
          options:[{name:'Foto.png',size:2000},{name:'Rider.pdf',size:5000}]}
        else {
          selection=data.selection
          importState={status:'done',added:1,skipped:0,duplicates:0,ids:['rider']}
        }
      }
      return route.fulfill({json:importState})
    }
    if(path==='/api/materials/0/1' && route.request().method()==='POST'){
      removed=route.request().postDataJSON()
      return route.fulfill({json:{ok:true}})
    }
    if (path.startsWith('/api/materials/')) {
      if (path === '/api/materials/2')
        return route.fulfill({ json: { items: [{
          id: 'archive', hash: 'repeated', name: 'Band.png', size: photo.size,
          category: 'photo', mime: photo.image, method: 'manual', excerpt: '',
        }] } })
      if (path.endsWith('/preview'))
        return route.fulfill({ path: 'src-tauri/icons/icon.png' })
      if (route.request().method() === 'GET')
        return route.fulfill({ json: { items: [] } })
      const request = route.request()
      const form = await new Response(request.postDataBuffer(), {
        headers: { 'content-type': request.headers()['content-type'] },
      }).formData()
      const file = form.get('file')
      uploads.push(file.name)
      const image = file.name.endsWith('.png')
      return route.fulfill({
        json: {
          item: {
            id: String(uploads.length),
            name: file.name,
            size: file.size,
            method: 'local',
            category: image ? 'logo' : 'bio',
            kinds: file.name === 'EPK.pdf' ? ['bio','rider','logo','artwork','other'] : undefined,
            mime: image ? 'image/png' : 'application/octet-stream',
            excerpt: image ? '' : await file.text(),
          },
        },
      })
    }
    const responses = {
      '/api/research/1': {
        operation: running ? { scope: 'mail', state: 'running' } : undefined,
        progress: checks.length
          ? { state: running ? 'running' : 'done', count: 1 }
          : undefined,
        status: webCalls ? 'done' : 'idle',
        local: [],
        web: webCalls
          ? [
              {
                url: 'https://zebra.example/',
                city: '',
                genres: [],
                confirmed: false,
              },
            ]
          : [],
        profile: { status: 'ready', summary: 'Zebra spielt Rock.', mail: 11 },
        applications: [
          {
            id: 11,
            text: 'Wir würden gerne bei euch spielen.',
            files: [],
            material: [
              {
                label: 'EPK',
                url: 'https://drive.google.com/drive/folders/abcdefghij123',
                suggestion: 'sample',
              },
            ],
          },
        ],
      },
      '/api/research/0': {
        status: 'idle',
        local: [],
        web: [],
        profile: { status: 'empty' },
        applications: [
          {
            id: 12,
            text: 'Wir würden gerne bei euch spielen.',
            files: [],
            material: [{label:'EPK',url:'https://atlas.example/epk',web:true}],
          },
        ],
      },
      '/api/session': { active: true },
      '/api/activity': {
        version: 1,
        artists: running ? { 1: { scope: 'mail', state: 'running' } } : {},
      },
      '/api/workspace': {
        config: {
          configured: true,
          version: 1,
          edition: 1,
          activity: {
            artists: running ? { 1: { scope: 'mail', state: 'running' } } : {},
          },
          count: 0,
          mailIndex: [],
        },
        state:
          new URL(route.request().url()).searchParams.get('rev') === '1'
            ? null
            : { artists, events: [], drafts: [] },
        revision: 1,
      },
      '/api/letters': {
        artistChecks: {
          1: [
            {
              scope: 'mail',
              city: '',
              genres: [],
              lineup: '',
              links: [
                ...['track/lovebug','album/the-album','music'].map(path=>({
                  source:11, url:'https://zebra.bandcamp.com/'+path, video:false,title:'',confirmed:true
                })),
                ...Array.from({ length: 10 }, (_, i) => ({
                  source: 11,
                  url: 'https://www.instagram.com/reel/clip' + i + '/',
                  video: true,
                  title: '',
                  confirmed: true,
                })),
                {
                  source: 11,
                  url: 'https://vimeo.com/23456',
                  video: true,
                  title: '',
                  confirmed: true,
                },
                {
                  source: 11,
                  url: 'https://youtu.be/example',
                  video: true,
                  title: 'Unsere Single',
                  confirmed: true,
                },
                {
                  source: 11,
                  url: 'https://m.youtube.com/watch?v=show',
                  video: true,
                  title: 'Live im Club',
                  confirmed: true,
                },
              ],
              excluded: ['https://instagram.com/other-act/'],
            },
          ],
        },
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
  const profile = p.locator('.artistProfile')
  await profile.waitFor()
  const shortcut = profile.locator('.coverResearch')
  const checkSpacing = async () => {
    const box = await shortcut.boundingBox()
    const close = await p.locator('.modal-artist .windowClose').boundingBox()
    const photos = await profile.locator('.bandPhotos').boundingBox()
    assert(box.x + box.width < close.x)
    assert(photos.y > box.y + box.height || photos.x + photos.width < box.x)
  }
  await profile.locator('.bandPhotos').waitFor()
  const bandcamp = profile.locator('.bandLinks a[href*="bandcamp"]')
  assert.equal(await bandcamp.count(),1)
  assert.equal(await bandcamp.getAttribute('href'),'https://zebra.bandcamp.com/')
  const videos = profile.locator('.artistVideos')
  assert.deepEqual(await videos.locator('a:visible').allTextContents(), [
    'Unsere Single',
    'Live im Club',
  ])
  const reels = videos.getByText('10 Instagram-Reels', { exact: true })
  await reels.click()
  assert.equal(await videos.locator('a[href*="/reel/"]:visible').count(), 10)
  await p.keyboard.press('Enter')
  assert.equal(await videos.locator('a:visible').count(), 2)
  const moreVideos = videos.getByText('1 weiteres Video', { exact: true })
  await moreVideos.click()
  assert.equal(await videos.locator('a[href*="vimeo"]:visible').count(), 1)
  await moreVideos.click()
  assert.equal(await profile.locator('.materialTile').count(), 4)
  assert.equal(await profile.locator('.materialHead h3 span').innerText(), '4')
  assert.equal(await profile.locator('.bandLinks a[href*="Abc123"]').count(), 1)
  await p
    .context()
    .grantPermissions(['clipboard-write'], { origin: 'https://bucko.test' })
  const yBeforeCopy = (await profile.locator('.artistInfo').boundingBox()).y
  await click('Adresse kopieren')
  await p.locator('.toast', { hasText: 'Adresse kopiert' }).waitFor()
  assert.equal(await profile.getByText('Adresse kopiert').count(), 0)
  assert.equal(
    (await profile.locator('.artistInfo').boundingBox()).y,
    yBeforeCopy,
  )
  await p.mouse.move(0, 0)
  await p.waitForTimeout(300)
  assert.equal(await shortcut.evaluate((e) => getComputedStyle(e).opacity), '0')
  await click('Pressekit gefunden')
  await p.getByRole('button', { name: 'Freigeben und auswählen' }).waitFor()
  await click('Freigabe schließen')
  await profile.locator('.coverWrap').hover()
  await p.waitForTimeout(190)
  assert.equal(await shortcut.evaluate((e) => getComputedStyle(e).opacity), '1')
  assert.equal(webCalls, 0)
  await checkSpacing()
  await shortcut.click()
  await p.getByText('Mails erneut auswerten').waitFor()
  await p.getByText('Mails erneut auswerten').click()
  await p.getByText(/Prüfung läuft im Hintergrund/).waitFor()
  await p.mouse.click(15, 15)
  await p.locator('.artistCheckNotice').waitFor({ state: 'detached' })
  await p.mouse.move(0, 0)
  await p.waitForTimeout(200)
  assert.equal(await shortcut.evaluate((e) => getComputedStyle(e).opacity), '1')
  await click('Schließen')
  await card.getByText('KI prüft …').waitFor()
  await card.locator('.portrait').click()
  await shortcut.click()
  await p.getByText(/Prüfung läuft im Hintergrund/).waitFor()
  running = false
  await p.getByText(/Eine Quelle geprüft/).waitFor()
  assert.equal(await profile.locator('a[href*="other-act"]').count(), 0)
  assert.equal(
    await profile.locator('.artistVideos a').first().innerText(),
    'Unsere Single',
  )
  await click('Zurück zur Auswahl')
  await p.getByText('Pressematerial auswerten').click()
  await p.getByText(/Eine Quelle geprüft/).waitFor()
  await click('Zurück zur Auswahl')
  assert.deepEqual(checks, ['mail', 'material'])
  assert.equal(webCalls, 0)
  await p.getByText('Im Internet recherchieren').click()
  await p.locator('.webResults a[href="https://zebra.example/"]').waitFor()
  assert.equal(webCalls, 1)
  await click('Zurück zur Auswahl')
  await p.getByText('Komplettes Profil prüfen').click()
  await p.getByText(/Eine Quelle geprüft/).waitFor()
  assert.equal(webCalls, 2)
  assert.deepEqual(checks, ['mail', 'material', 'all'])
  await click('KI-Recherche schließen')
  const proposals = profile.locator('.profileSuggestions')
  assert.equal(await proposals.locator('button').count(), 6)
  assert(
    await proposals.evaluate(
      (el) =>
        el.scrollHeight > el.clientHeight &&
        el.clientHeight ===
          el.children[1].getBoundingClientRect().bottom -
            el.getBoundingClientRect().top,
    ),
  )
  const plan = profile.getByRole('button', { name: 'Termin planen' })
  await click('Spätere Mailvorschläge')
  assert(
    await proposals.evaluate(
      (el) =>
        el.scrollTop > 0 && el.scrollTop + el.clientHeight < el.scrollHeight,
    ),
  )
  await click('Frühere Mailvorschläge')
  assert.equal(await proposals.evaluate((el) => el.scrollTop), 0)
  const initialY = (await plan.boundingBox()).y
  await proposals.evaluate((el) => (el.scrollTop = el.scrollHeight))
  assert(await proposals.evaluate((el) => el.scrollTop > 0))
  assert.equal((await plan.boundingBox()).y, initialY)
  await proposals.evaluate((el) => (el.scrollTop = 0))
  await click('Link hinzufügen')
  const editor = p.locator('.profileLinkEditor')
  const field = editor.getByLabel('Link zur Band')
  const add = editor.getByRole('button', { name: 'Hinzufügen', exact: true })
  for (const invalid of [
    'javascript:alert(1)',
    'mailto:hi@example.org',
    'https://user:pass@example.org',
    'https://',
    'not a link',
  ]) {
    await field.fill(invalid)
    assert(await add.isDisabled())
  }
  await field.fill('zebra.bandcamp.com?utm_source=test')
  assert(await add.isDisabled())
  await field.fill('instagram.com/zebraband/?igsh=abc')
  assert.equal(await editor.getByRole('status').innerText(), 'Instagram')
  const saved = p.waitForRequest(
    (r) =>
      r.method() === 'POST' &&
      r.url().endsWith('/api/workspace') &&
      r.postDataJSON().state.artists[1].profileLinks?.length === 1,
  )
  await add.click()
  await saved
  await profile.locator('a[href="https://instagram.com/zebraband/"]').waitFor()
  assert.deepEqual(savedLinks, ['https://instagram.com/zebraband/'])
  await click('Link hinzufügen')
  await field.fill('https://www.instagram.com/ZebraBand')
  assert(await add.isDisabled())
  await click('Instagram bearbeiten')
  await field.fill('open.spotify.com/artist/123?si=xyz')
  await editor.getByRole('button', { name: 'Speichern' }).click()
  await profile
    .locator('a[href="https://open.spotify.com/artist/123"]')
    .waitFor()
  await click('Link hinzufügen')
  await click('Spotify entfernen')
  await editor.getByRole('button', { name: 'Entfernen', exact: true }).click()
  await click('Bandlinks schließen')
  assert.equal(
    await profile.locator('a[href*="spotify.com/artist/123"]').count(),
    0,
  )
  await profile.locator('.bandNameEdit button').click()
  await profile.getByLabel('Bandname', { exact: true }).fill('Test')
  await p.keyboard.press('Escape')
  assert.equal(
    await profile.locator('.bandNameEdit strong').innerText(),
    'Zebra',
  )
  await profile.locator('.cityEdit button').click()
  await profile.getByLabel('Herkunftsort').fill('Mainz')
  await p.keyboard.press('Enter')
  assert.equal(await profile.locator('.cityEdit button').innerText(), 'Mainz')
  await profile.locator('.cityEdit button').click()
  await profile.getByLabel('Herkunftsort').fill('Ludwigshafen am Rhein')
  await p.keyboard.press('Enter')
  await p.mouse.move(0, 0)
  await p.waitForTimeout(380)
  await p.screenshot({ path: 'test-results/profile-wide.png' })
  assert.match(
    await profile.locator('.artistInfo').innerText(),
    /Zebra spielt Rock/,
  )
  assert.doesNotMatch(
    await profile.locator('.artistInfo').innerText(),
    /bei euch/,
  )
  const pencil = profile.locator('.artistInfo .icon')
  assert.equal(await pencil.evaluate((e) => getComputedStyle(e).opacity), '0')
  await profile.locator('.artistInfo').hover()
  await p.waitForTimeout(210)
  assert.equal(await pencil.evaluate((e) => getComputedStyle(e).opacity), '1')
  await profile.locator('.rating button').nth(1).hover()
  assert.deepEqual(
    await profile
      .locator('.rating svg')
      .evaluateAll((nodes) =>
        nodes.map((el) => getComputedStyle(el).fill !== 'none'),
      ),
    [true, true, false, false, false],
  )
  await profile.getByRole('button', { name: 'Booking-Status' }).click()
  await p.locator('.statusOptions').getByText('Zugesagt').click()
  await click('Abbrechen')
  await profile.locator('.profileStatus').click()
  await p.locator('.statusOptions').getByText('Interessant').click()
  assert.equal(
    await profile.locator('.profileStatus').innerText(),
    'Interessant',
  )
  await click('Quellen & Zuordnung')
  await p.locator('.artistSources').waitFor()
  await p.keyboard.press('Escape')
  await click('Booking-Verlauf')
  await p.locator('.bookingHistory .hit').first().click()
  await p
    .locator('.mailModal')
    .getByText('Originalmail', { exact: true })
    .waitFor()
  await click('Mail schließen')
  await p.locator('.bookingHistory .windowClose').click()
  await profile.locator('.bandTags').click()
  await click('Genres schließen')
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
  assert.equal(await proposals.locator('button').count(), 2)
  assert(await proposals.evaluate((el) => el.scrollHeight === el.clientHeight))
  await profile.locator('.addInfo').waitFor()
  assert.equal(await profile.locator('.artistContacts .artistWebsite').innerText(),'atlas.example')
  assert.equal(await profile.locator('.artistInfo a[href="https://www.atlas.example/"]').count(),0)
  assert.doesNotMatch(
    await profile.locator('.artistInfo').innerText(),
    /bei euch/,
  )
  await click('Material hinzufügen')
  await click('Freigeben und auswählen')
  await p.locator('.chooseFiles').waitFor()
  assert(await p.locator('.chooseFiles .primary').isDisabled())
  await p.getByText('Rider.pdf').click()
  await click('1 importieren')
  await p.getByText('1 importiert').waitFor()
  assert.deepEqual(selection,[1])
  await click('Material hinzufügen')
  await p.getByLabel('Materialdateien').setInputFiles({
    name: 'Presskit.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({
        'Fotos/Logo.png': readFileSync('src-tauri/icons/128x128.png'),
        'Texte/Biografie.txt': strToU8('Wir sind Atlas.'),
        'EPK.pdf': strToU8('Presseinfo'),
        '__MACOSX/._info.txt': strToU8('metadata'),
      }),
    ),
  })
  await p.getByText('3 hinzugefügt').waitFor()
  assert.deepEqual(uploads, ['Logo.png', 'Biografie.txt', 'EPK.pdf'])
  await click('Zuordnung · EPK.pdf')
  const editMaterial = p.getByRole('dialog', { name: 'Material bearbeiten' })
  await editMaterial.waitFor()
  const kind = editMaterial.getByLabel('Einordnen als · EPK.pdf')
  assert.equal(await kind.inputValue(), 'bio')
  assert.equal(await kind.locator('option[value="photo"],option[value="audio"]').count(), 0)
  assert.equal(await editMaterial.getByText(/Profilbild aus allen Bandfotos/).count(), 0)
  await p.waitForFunction(() => {
    const menu = document.querySelector('.materialSettings')
    const box = menu.getBoundingClientRect()
    const close = menu.querySelector('.windowClose').getBoundingClientRect()
    return Math.abs(box.top - close.top) < 2 && Math.abs(box.right - close.right) < 2
  })
  await click('Bearbeitung schließen')
  assert.equal(await p.locator('.profile .bandPhotos').count(), 1)
  const remove=profile.getByRole('button',{name:'Datei entfernen · Logo.png'})
  await remove.hover()
  await remove.click()
  await click('Abbrechen')
  assert.equal(removed,undefined)
  await remove.click()
  await click('Löschen')
  await remove.waitFor({state:'detached'})
  assert.deepEqual(removed,{remove:true})
  await click('Zuordnung · Biografie.txt')
  await p.getByRole('dialog',{name:'Material bearbeiten'}).waitFor()
  await click('Als Bandinfo prüfen')
  assert.equal(
    await p.getByLabel('Pressetext', { exact: true }).inputValue(),
    'Wir sind Atlas.',
  )
  await click('Abbrechen')
  await click('Schließen')
  await sort('Beste Bewertung')
  assert.deepEqual(await gallery(), ['Morgen', 'Atlas', 'Zebra'])
  await p.locator('.portrait').first().click()
  await profile.getByRole('button', { name: 'Zuordnung · Band.png' }).waitFor()
  assert.equal(await profile.locator('.materialTile').count(), 1)
  await click('Zuordnung · Band.png')
  await editMaterial.getByText('KI wählt ein Profilbild aus allen Bandfotos').waitFor()
  await click('Bearbeitung schließen')
  await click('1 Bild im Bandprofil')
  assert.equal(await viewer.locator('a').getAttribute('href'), '/api/materials/2/archive')
  await p.keyboard.press('Escape')
  await viewer.waitFor({ state: 'detached' })
  await click('Schließen')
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
  assert(await profile.evaluate((el) => el.clientWidth === el.scrollWidth))
  await p.screenshot({ path: 'test-results/artist-photos.png' })
  await checkSpacing()
  await p.setViewportSize({ width: 320, height: 680 })
  await checkSpacing()
  assert.deepEqual(errors, [])
  console.log(
    'Artist sorting, hover preview, multi-mail photos and downloads OK',
  )
} finally {
  await browser.close()
}

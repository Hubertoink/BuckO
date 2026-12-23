import DOMPurify from 'dompurify'
import { pretty, today, type Band, type Slot } from './data'
import type { Promotions } from './Marketing'

export const libraryId = '00000000-0000-4000-8000-000000000000'
export const blocks = {
  text: 'Text',
  heading: 'Überschrift',
  banner: 'Farbfläche',
  event: 'Konzertkarte',
  button: 'Button',
  photo: 'Bild',
  flux: 'Flux',
  grain: 'Grain Flow',
  logo: 'Logo',
  line: 'Trennlinie',
  social: 'Social Links',
  marketing: 'Marketinglinks',
  contact: 'Bandkontakt',
}
export const platforms = {
  url: 'Website',
  instagram: 'Instagram',
  facebook: 'Facebook',
}
export const channels = Object.keys(platforms) as (keyof typeof platforms)[]
export type Kind = keyof typeof blocks
export type Block = {
  kind: Kind
  text?: string
  rich?: string
  url?: string
  instagram?: string
  facebook?: string
  linkNames?: Partial<Record<keyof typeof platforms, string>>
  bytes?: number
  effect?: import('./effects/render').Effect
}
export const colors = {
  iris: '#bda6ff',
  mint: '#80deb9',
  rose: '#ffa7ce',
  sun: '#ffcf85',
  sky: '#9dcfff',
}
export type Design = {
  id: string
  name: string
  signature: boolean
  subject: string
  tone: keyof typeof colors
  size: 'small' | 'normal' | 'large'
  blocks: Block[]
}
export type Library = { items: Design[]; initial?: string; reply?: string }
export const block = (kind: Kind, text?: string): Block => ({ kind, text })
export const createDesign = (
  signature: boolean,
  name: string,
  id: string,
  ...parts: Block[]
): Design => ({
  signature,
  id,
  name,
  subject: '',
  tone: 'iris',
  size: signature ? 'small' : 'normal',
  blocks: parts,
})
const text = (s: string) => block('text', s)
const sample = (
  id: string,
  name: string,
  subject: string,
  ...parts: Block[]
) => ({ ...createDesign(false, name, id, ...parts), subject })
export const defaults: Library = {
  items: [
    sample(
      'info',
      'Veranstaltungsinfos',
      'Infos für [Band] am [Konzertdatum]',
      block('banner', 'Euer Konzert'),
      text('Hoi [Vorname],\n\nhier sind die Infos für euren Auftritt.'),
      block('event'),
      text('Meldet euch gerne, wenn ihr noch Fragen habt.'),
      block('marketing'),
    ),
    sample(
      'confirm',
      'Booking-Zusage',
      'Zusage für [Band] am [Konzertdatum]',
      text(
        'Hoi [Vorname],\n\nwir freuen uns, euch am [Konzertdatum] bei uns begrüßen zu dürfen!',
      ),
      block('event'),
    ),
    sample(
      'proposal',
      'Terminvorschlag',
      'Terminvorschlag für [Band]',
      text(
        'Hoi [Vorname],\n\nhättet ihr Lust, bei uns zu spielen? Folgende Termine könnten wir euch anbieten.\n\n[Terminvorschläge]\n\nGebt uns gern Bescheid, was für euch passt.',
      ),
    ),
    sample(
      'press',
      'Pressematerial',
      'Presseinfos für den [Konzertdatum]',
      text(
        'Hoi [Vorname],\n\nschickt uns bitte bis [Deadline] ein aktuelles Bandfoto, die Fotocredits und einen kurzen Pressetext für die Ankündigung.',
      ),
    ),
    sample(
      'decline',
      'Absage',
      'Eure Booking-Anfrage',
      text(
        'Hoi [Vorname],\n\ndanke für eure Anfrage und die Musik! Leider haben wir aktuell keinen passenden Slot für euch.',
      ),
    ),
    sample(
      'share',
      'Band weiterempfehlen',
      'Bandtipp · [Band]',
      text(
        'Hallo zusammen,\n\ndiese Band könnte zu eurer Konzertreihe passen.',
      ),
      block('contact'),
    ),
    createDesign(
      true,
      'Ausführlich',
      'full',
      text('Liebe Grüße\n[Name]'),
      block('line'),
      block('heading', '[Veranstaltungsort]'),
      text('[Kontakt]'),
    ),
    createDesign(true, 'Kurz', 'short', text('Viele Grüße\n[Name]')),
  ],
}
export const tokens = [
  'Vorname',
  'Band',
  'Konzertdatum',
  'Terminvorschläge',
  'Beginn',
  'Weitere Bands',
  'Band-E-Mail',
  'Band-Website',
  'Deadline',
  'Veranstaltungsort',
]
export const unresolved = (s: string) => [
  ...new Set(
    (s.match(/\[[^\]\n]{1,55}\]/g) ?? []).filter(
      (k) =>
        [...tokens, 'Kontakt', 'Name', 'Bild', 'Logo', 'Button-Link'].includes(
          k.slice(1, -1),
        ) || /ergänzen|einfügen|eintragen/i.test(k),
    ),
  ),
]
export function urlOf(s?: string) {
  if (!s) return ''
  try {
    const u = new URL(s.trim())
    return ['https:', 'http:'].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.href
      : ''
  } catch {
    return ''
  }
}
export function esc(s = '') {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
export function artistDates(
  band: Band | undefined,
  artists: Band[],
  events: Slot[],
) {
  return (
    band
      ? events.filter((e) => artists[e.band]?.group === band.group)
      : [...events]
  ).sort((a, b) => {
    const past = a.date < today,
      other = b.date < today
    if (past !== other) return past ? 1 : -1
    return (
      (past ? -1 : 1) *
      (a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    )
  })
}
export function context(
  band: Band | undefined,
  slot: Slot | undefined,
  artists: Band[],
  events: Slot[],
  links: Promotions,
) {
  const others = slot
    ? events
        .filter(
          (e) =>
            e.date === slot.date &&
            e.kind === 2 &&
            artists[e.band]?.group !== band?.group,
        )
        .map((e) => artists[e.band]?.name)
        .filter(Boolean)
    : []
  const options = band
    ? artistDates(band, artists, events).filter(
        (s) =>
          s.kind !== 2 &&
          s.date >= today &&
          !events.some(
            (e) =>
              e.date === s.date &&
              e.kind === 2 &&
              e.time === s.time &&
              e.role === s.role,
          ),
      )
    : []
  const name = band?.contactName || band?.sender
  const values: Record<string, string | undefined> = {
    Vorname:
      name && !name.includes('@') && name !== band?.name
        ? name.trim().split(/\s+/)[0]
        : undefined,
    Band: band?.name,
    'Band-E-Mail': band?.email,
    'Band-Website': urlOf(band?.website),
    Terminvorschläge: options.map((s) => '• ' + pretty(s.date)).join('\n'),
    Konzertdatum: slot ? pretty(slot.date) : undefined,
    Beginn: slot?.time ? slot.time + ' Uhr' : undefined,
    'Weitere Bands': others.join(' & '),
  }
  const fill = (value = '') =>
    value.replace(
      /\[([^\]\n]+)\]/g,
      (raw, k) => (Object.hasOwn(values, k) && values[k]) || raw,
    )
  return { fill, others, night: slot ? links[slot.date] : undefined }
}
export type Context = ReturnType<typeof context>
function line(s: string) {
  return esc(s).replace(/\r?\n/g, '<br>')
}
// Formatting is the only markup accepted in a text block. Substitute tokens
// in text nodes so contact fields can never supply HTML or attributes.
export function formattedText(b: Block, fill?: Context['fill']) {
  if (!b.rich) return line(fill ? fill(b.text) : (b.text ?? ''))
  const fragment = DOMPurify.sanitize(b.rich, {
    ALLOWED_TAGS: [
      'b',
      'strong',
      'i',
      'em',
      'u',
      'br',
      'div',
      'p',
      'ul',
      'ol',
      'li',
    ],
    ALLOWED_ATTR: [],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  })
  const template = document.createElement('template')
  if (!fragment) return ''
  template.content.append(fragment)
  if (fill) {
    const walker = document.createTreeWalker(
      template.content,
      NodeFilter.SHOW_TEXT,
    )
    const nodes: Text[] = []
    while (walker.nextNode()) nodes.push(walker.currentNode as Text)
    for (const node of nodes) {
      const text = fill(node.data)
      if (text !== node.data)
        node.replaceWith(
          ...text
            .split(/(\n)/)
            .map((s) => (s === '\n' ? document.createElement('br') : s)),
        )
    }
  }
  return template.innerHTML
}
export function renderBlocks(doc: Design, ctx: Context) {
  const { fill, others, night } = ctx
  const tone = Object.hasOwn(colors, doc.tone) ? doc.tone : 'iris'
  const size = ['small', 'normal', 'large'].includes(doc.size)
    ? doc.size
    : 'normal'
  const attrs = ' data-tone="' + tone + '" data-size="' + size + '"'
  const link = (
    name: string,
    url?: string,
    kind = 'social',
    icon = 'website',
  ) =>
    urlOf(url)
      ? '<a data-block="' +
        kind +
        '" data-icon="' +
        icon +
        '"' +
        attrs +
        ' href="' +
        esc(urlOf(url)) +
        '">' +
        esc(name) +
        '</a>'
      : ''
  const html = doc.blocks
    .map((b) => {
      const content = fill(b.text)
      const wrap = (kind: string, html: string) =>
        '<div data-block="' + kind + '"' + attrs + '>' + html + '</div>'
      switch (b.kind) {
        case 'event':
          return wrap(
            'event',
            '<strong>' +
              esc(fill('[Konzertdatum] · [Beginn]')) +
              '</strong><br>' +
              esc([fill('[Band]'), ...others].join(' × ')),
          )
        case 'line':
          return wrap('line', '<br>')
        case 'button':
          return wrap(
            'links',
            link(content || 'Öffnen', fill(b.url), 'button') || '[Button-Link]',
          )
        case 'marketing':
        case 'social': {
          const items =
            b.kind === 'marketing'
              ? [
                  night?.website?.url,
                  night?.instagram?.url,
                  night?.facebook?.url,
                ]
              : [fill(b.url), fill(b.instagram), fill(b.facebook)]
          const urls = items
            .map((url, i) => {
              const key = channels[i]
              const name = fill(b.linkNames?.[key]).trim() || platforms[key]
              return link(name, url, 'social', platforms[key].toLowerCase())
            })
            .filter(Boolean)
          return urls.length ? wrap('links', urls.join(' &nbsp; ')) : ''
        }
        case 'logo':
        case 'flux':
        case 'grain':
        case 'photo':
          return b.url
            ? wrap(
                b.kind === 'logo' ? 'logo' : 'photo',
                '<img alt="' +
                  esc(content || blocks[b.kind]) +
                  '" data-block="' +
                  (b.kind === 'logo' ? 'logo' : 'photo') +
                  '" data-bytes="' +
                  Number(b.bytes || 0) +
                  '" src="' +
                  esc(b.url) +
                  '">',
              )
            : wrap('text', '[' + blocks[b.kind] + ']')
        case 'contact':
          return wrap(
            'text',
            '<strong>' +
              esc(fill('[Band]')) +
              '</strong><br>' +
              esc(fill('[Band-E-Mail]')) +
              (urlOf(fill('[Band-Website]'))
                ? '<br>' + link('Website', fill('[Band-Website]'))
                : ''),
          )
        case 'text':
          return wrap('text', formattedText(b, ctx.fill) || '<br>')
        case 'banner':
        case 'heading':
          return wrap(b.kind, line(content) || '<br>')
        default:
          return ''
      }
    })
    .join('')
  return doc.signature ? '<div data-block="signature">' + html + '</div>' : html
}
export function defaultSignature(design: Library, reply: boolean) {
  return design.items.find(
    (t) => t.signature && t.id === (reply ? design.reply : design.initial),
  )
}

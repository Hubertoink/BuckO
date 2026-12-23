import { parse } from 'parse5'
import { download } from './web-covers.mjs'
import { publicURL } from './research.mjs'

const domain = (u) => u.hostname.replace(/^www\./, '')
const normalize = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()
export const mentions = (s, band) =>
  !!normalize(band) &&
  (' ' + normalize(s) + ' ').includes(' ' + normalize(band) + ' ')

export function dateIn(text, date) {
  const [year, month, d] = date.split('-')
  const words = new Date(date + 'T12:00Z').toLocaleString('de-DE', {
    month: 'long',
  })
  return (
    text.includes(date) ||
    new RegExp(
      '\\b0?' +
        Number(d) +
        '[.\\-/ ]+0?(?:' +
        Number(month) +
        '|' +
        words +
        ')[.,\\-/ ]+' +
        year +
        '\\b',
      'iu',
    ).test(text)
  )
}

function extract(html, base) {
  const links = new Map(),
    titles = [],
    text = []
  function walk(node) {
    if (
      [
        'nav',
        'footer',
        'script',
        'style',
        'template',
        'noscript',
        'svg',
      ].includes(node.tagName)
    )
      return
    if (node.nodeName === '#text') {
      text.push(node.value)
      return
    }
    const index = text.length
    for (const child of node.childNodes || []) walk(child)
    if (node.tagName === 'h1' || node.tagName === 'title')
      titles.push(text.slice(index).join(' '))
    if (node.tagName !== 'a') return
    const href = node.attrs.find((a) => a.name === 'href')?.value
    if (!href) return
    try {
      const url = new URL(href, base)
      if (
        domain(url) !== domain(base) ||
        url.protocol !== 'https:' ||
        !publicURL(url.href)
      )
        return
      url.hash = ''
      if (url.href === base.href || url.pathname === '/' || url.search) return
      const label =
        decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1)) +
        ' ' +
        text.slice(index).join(' ')
      if (!links.has(url.href) || label.length > links.get(url.href).length)
        links.set(url.href, label)
    } catch {}
  }
  walk(parse(html))
  return { links, titles, text: text.join(' ').replace(/\s+/g, ' ') }
}

// Follow only event candidates on the venue's own site. A name in a
// sidebar, a calendar overview or a search result alone is insufficient.
export async function venuePages(
  source,
  nights,
  read = download,
  titles = new Map(),
) {
  const base = new URL(source)
  const signal = AbortSignal.timeout(12000)
  async function page(url) {
    const res = await read(url, 'page', signal)
    const final = new URL(res.url)
    if (domain(final) !== domain(base)) throw Error('Different website')
    return { ...extract(res.bytes.toString('utf8'), final), url: final.href }
  }
  const index = await page(source)
  const results = [],
    cache = new Map()
  for (const { date, bands } of nights) {
    const choices = [...index.links]
      .map(([url, label]) => ({
        url,
        score: bands.filter((b) => mentions(label, b)).length,
      }))
      .filter((x) => x.score)
      .sort((a, b) => b.score - a.score)
    const matches = new Set()
    for (const { url } of choices.slice(0, 2)) {
      if (!cache.has(url)) {
        if (cache.size >= 6 || signal.aborted) break
        cache.set(url, await page(url).catch(() => null))
      }
      const detail = cache.get(url)
      if (
        !detail ||
        detail.url === index.url ||
        !detail.titles.some((title) => bands.every((b) => mentions(title, b)))
      )
        continue
      const pos = detail.text
        .toLowerCase()
        .indexOf(
          detail.titles.at(-1)?.trim().replace(/\s+/g, ' ').toLowerCase(),
        )
      if (
        pos >= 0 &&
        dateIn(detail.text.slice(Math.max(0, pos - 45), pos + 420), date)
      )
        matches.add(detail.url)
    }
    if (matches.size === 1) {
      const url = [...matches][0]
      const title = [...cache.values()].find((d) => d?.url === url)?.titles[0]
      if (title) titles.set(date, title.replace(/\s+/g, ' ').slice(0, 160))
      results.push({ date, ch: 'website', url })
    }
  }
  return results
}

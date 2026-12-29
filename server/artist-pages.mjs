import { parse } from 'parse5'
import { download } from './web-covers.mjs'
import { googleFolder } from './google-drive.mjs'
import { isProtonShare } from './proton.mjs'
import { redact } from './booking-ai.mjs'
import { digest } from './organize.mjs'

const cloud = (href) =>
  googleFolder(href)
    ? 'Google Drive'
    : isProtonShare(href)
      ? 'Proton Drive'
      : ''
export function siteTarget(raw) {
  try {
    const url = new URL(raw)
    if (
      url.protocol !== 'https:' ||
      url.port ||
      url.username ||
      url.password ||
      url.hash ||
      url.search ||
      redact(url.href) !== url.href ||
      /drive\.|sharepoint|cloud\.|dropbox|we\.tl|\/share\/|unsubscribe|abmelden|opt.out|login|logout|tracking|\/pixel|\/confirm|\/token|\.zip$|\/[a-z\d_-]{45,}/i.test(
        url.href,
      )
    )
      return
    return url
  } catch {}
}

export function pageSource(html, page, source) {
  const urls = [],
    contexts = [],
    folders = [],
    labels = [],
    lines = []
  let length = 0
  function walk(n) {
    if (
      length > 50000 ||
      [
        'script',
        'style',
        'template',
        'noscript',
        'svg',
        'form',
        'head',
      ].includes(n.tagName)
    )
      return
    if (n.nodeName === '#text') {
      const s = n.value.trim()
      if (s) {
        lines.push(s)
        length += s.length
      }
      return
    }
    const attrs = Object.fromEntries(
      (n.attrs || []).map((a) => [a.name, a.value]),
    )
    const raw =
      n.tagName === 'a' ? attrs.href : n.tagName === 'iframe' ? attrs.src : null
    const start = lines.length
    for (const child of n.childNodes || []) walk(child)
    if (!raw || raw.startsWith('#')) return
    try {
      const u = new URL(raw, page)
      if (
        u.protocol !== 'https:' ||
        u.port ||
        u.username ||
        u.password ||
        u.href.length > 1500
      )
        return
      const label = redact(
        lines.slice(start).join(' ') ||
          attrs.title ||
          attrs['aria-label'] ||
          '',
      ).slice(0, 120)
      const before = redact(
        lines.slice(Math.max(0, start - 3), start).join(' '),
      ).slice(-180)
      const provider = cloud(u.href)
      if (provider) {
        if (folders.length < 8 && !folders.some((f) => f.original === u.href))
          folders.push({
            provider,
            label,
            before,
            original: u.href,
            target: digest(u.href),
          })
        return
      }
      if (
        redact(u.href) !== u.href ||
        /unsubscribe|abmelden|mailto:|privacy|impressum|opt.out|login|logout/i.test(
          u.href,
        )
      )
        return
      if (n.tagName === 'iframe') {
        if (
          /^(www\.)?youtube(-nocookie)?\.com$/.test(u.hostname) &&
          /^\/embed\/[\w-]+$/.test(u.pathname)
        ) {
          u.href = 'https://www.youtube.com/watch?v=' + u.pathname.split('/')[2]
        } else if (
          u.hostname === 'open.spotify.com' &&
          u.pathname.startsWith('/embed/')
        )
          u.pathname = u.pathname.slice(6)
        else return
      }
      for (const k of [...u.searchParams.keys()])
        if (!['v', 'list'].includes(k)) u.searchParams.delete(k)
      if (urls.length < 40 && u.href !== page && !urls.includes(u.href)) {
        urls.push(u.href)
        contexts.push(before)
        labels.push(label)
      }
    } catch {}
  }
  walk(parse(html))
  const text = redact(lines.join(' '))
    .replace(/https?:\/\/\S+|\S+@\S+|(?:\+?\d[\s()/.-]*){8,}/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 9000)
  return { id: source, page, text, urls, contexts, labels, folders }
}

export async function readArtistPage(ref, read = download) {
  const u = siteTarget(ref.url)
  if (!u) throw Error('Not a public page')
  const response = await read(u.href, 'artist-page', AbortSignal.timeout(9000))
  const final = siteTarget(response.url)
  if (
    !final ||
    final.hostname.replace(/^www\./, '') !== u.hostname.replace(/^www\./, '')
  )
    throw Error('Redirect')
  if (response.mime === 'application/pdf')
    return { page: final.href, pdf: response.bytes }
  return pageSource(response.bytes.toString('utf8'), final.href, ref.source)
}

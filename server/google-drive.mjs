import { parse } from 'parse5'
import { imageInfo } from './media.mjs'

const MB = 1024 * 1024
const idPattern = /^[\w-]{10,150}$/
const hosts = new Set([
  'drive.google.com',
  'drive.usercontent.google.com',
  'docs.google.com',
])
function googleURL(raw) {
  const u = new URL(raw)
  if (
    u.protocol !== 'https:' ||
    u.port ||
    u.username ||
    u.password ||
    !hosts.has(u.hostname)
  )
    throw Error('Not a public Drive URL')
  return u
}
export function googleFolder(raw) {
  try {
    const u = googleURL(raw)
    if (u.hostname !== 'drive.google.com') return
    const id = u.pathname.match(
      /^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)\/?$/,
    )?.[1]
    if (!id || !idPattern.test(id)) return
    const key = u.searchParams.get('resourcekey')
    return { id, key: key && idPattern.test(key) ? key : '' }
  } catch {
    return
  }
}
function visit(node, fn) {
  if (fn(node) === false) return
  for (const child of node.childNodes || []) visit(child, fn)
}
const attr = (n, k) => n.attrs?.find((x) => x.name === k)?.value || ''
function label(node) {
  let s = ''
  visit(node, (c) => {
    if (c.nodeName === '#text') s += c.value
  })
  return s.trim()
}
// Use only the public folder listing. No scripts, cookies, account or external links.
export function driveEntries(html) {
  const entries = new Map()
  visit(parse(html), (node) => {
    let id = attr(node, 'data-id')
    let folder = false,
      name = '',
      doc = false,
      key = ''
    if (attr(node, 'class').split(/\s+/).includes('flip-entry')) {
      let href
      visit(node, (c) => {
        if (c.tagName === 'a') href = attr(c, 'href')
        if (attr(c, 'class').split(/\s+/).includes('flip-entry-title'))
          name = label(c)
      })
      try {
        const u = googleURL(href)
        const sub = googleFolder(href)
        folder = !!sub
        doc =
          u.hostname === 'docs.google.com' &&
          u.pathname.startsWith('/document/')
        id =
          sub?.id ||
          u.pathname.match(/^\/(?:file|document)\/d\/([\w-]+)/)?.[1] ||
          u.searchParams.get('id')
        key = sub?.key || u.searchParams.get('resourcekey')
      } catch {
        return false
      }
    } else if (idPattern.test(id)) {
      visit(node, (c) => {
        const type = attr(c, 'data-mime-type')
        if (
          type === 'application/vnd.google-apps.folder' ||
          /^(folder|ordner)\b/i.test(attr(c, 'aria-label'))
        )
          folder = true
        if (type === 'application/vnd.google-apps.document') doc = true
        const title = attr(c, 'data-tooltip') || attr(c, 'aria-label')
        if (
          !name &&
          title &&
          /\.(?:jpg|jpeg|png|gif|webp|pdf|md|txt)$/i.test(title)
        )
          name = title
        if (
          !name &&
          c.nodeName === '#text' &&
          /\.\w{2,5}$/.test(c.value.trim())
        )
          name = c.value.trim()
      })
    } else return
    if (!id || !idPattern.test(id)) return false
    entries.set(id, {
      id,
      key: key && idPattern.test(key) ? key : '',
      folder,
      doc,
      name,
    })
    return false
  })
  return [...entries.values()]
}

async function download(url, limit, request, listing = false) {
  let current = googleURL(url)
  const signal = AbortSignal.timeout(20000)
  for (let i = 0; i < 5; i++) {
    const response = await request(current.href, {
      redirect: 'manual',
      signal,
      credentials: 'omit',
    })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel()
      current = googleURL(new URL(response.headers.get('location'), current))
      continue
    }
    const type = response.headers.get('content-type') || ''
    if (
      !response.ok ||
      (!listing && /text\/html/i.test(type)) ||
      Number(response.headers.get('content-length')) > limit
    ) {
      await response.body?.cancel()
      throw Error('File unavailable')
    }
    let size = 0
    const parts = []
    for await (const part of response.body) {
      size += part.length
      if (size > limit) throw Error('Size limit')
      parts.push(part)
    }
    if (!size) throw Error('Empty')
    return Buffer.concat(parts)
  }
  throw Error('Drive redirect limit')
}
export async function readGoogleFolder(raw, emit, request = fetch) {
  const root = googleFolder(raw)
  if (!root) throw Error('Expected Google Drive folder')
  const seen = new Set([root.id])
  const folders = [root]
  let count = 0,
    total = 0,
    skipped = 0,
    attempts = 0
  for (const folder of folders) {
    const key = folder.key ? '&resourcekey=' + folder.key : ''
    let rows = []
    for (const url of [
      'https://drive.google.com/embeddedfolderview?id=' + folder.id + key,
      'https://drive.google.com/drive/folders/' + folder.id + '?hl=en' + key,
    ]) {
      try {
        rows = driveEntries(
          (await download(url, 5 * MB, request, true)).toString(),
        )
      } catch {}
      if (rows.length) break
    }
    if (!rows.length) skipped++
    for (const row of rows) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      if (row.folder) {
        if (
          /pre[- ]?listening|set[- ]?lists?|gema|sheet music|notenblätter|trailer|audio[- ]?files|musikvideos?/i.test(
            row.name,
          )
        ) {
          skipped++
          continue
        }
        if (folders.length < 9) folders.push(row)
        else skipped++
        continue
      }
      const name = row.doc ? row.name + '.pdf' : row.name.replace(/["”»]$/, '')
      if (
        !/\.(png|jpe?g|gif|webp|svg|pdf|txt|md)$/i.test(name) ||
        /sheet music|songbook|notenblätter|partitur/i.test(name) ||
        count >= 24 ||
        total >= 150 * MB ||
        attempts >= 40
      ) {
        skipped++
        continue
      }
      const url = row.doc
        ? 'https://docs.google.com/document/d/' + row.id + '/export?format=pdf'
        : 'https://drive.usercontent.google.com/download?export=download&id=' +
          row.id
      attempts++
      try {
        const bytes = await download(
          url + (row.key ? '&resourcekey=' + row.key : ''),
          Math.min(32 * MB, 150 * MB - total),
          request,
        )
        total += bytes.length
        if (
          /\.pdf$/i.test(name)
            ? !bytes.subarray(0, 5).equals(Buffer.from('%PDF-'))
            : /\.svg$/i.test(name)
              ? !/<svg[\s>]/i.test(bytes.subarray(0, 2000).toString()) ||
                /<script|<foreignObject|\son\w+\s*=|javascript:|<!ENTITY/i.test(
                  bytes.toString(),
                )
              : /\.(txt|md)$/i.test(name)
                ? bytes.includes(0)
                : !imageInfo(bytes).image
        )
          throw Error('Unsupported file')
        const hint = folder.name?.match(
          /logo|bandfoto|press photo|vita|biogra\w*|rider|technik/i,
        )?.[0]
        await emit({ name, bytes, hint })
        count++
      } catch {
        skipped++
      }
    }
  }
  if (!count) throw Error('No supported public files')
  return { count, skipped }
}

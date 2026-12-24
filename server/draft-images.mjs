import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { imageInfo } from './media.mjs'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
// Shared library images are private to the authenticated workspace.
const library = '00000000-0000-4000-8000-000000000000'
const limit = 6 * 1024 * 1024
export const socialIcons = new Map(
  ['website', 'instagram', 'facebook'].map((key) => [
    key,
    readFileSync(new URL('./mail-' + key + '.png', import.meta.url)),
  ]),
)

export async function uploadImage(query, check, { draft, data }) {
  check(
    typeof draft === 'string' && uuid.test(draft) && typeof data === 'string',
  )
  check(data.length <= Math.ceil(limit / 3) * 4, 413)
  const bytes = Buffer.from(data, 'base64')
  const { image } = imageInfo(bytes)
  check(
    image === 'image/png' ||
      image === 'image/jpeg' ||
      (draft === library && image === 'image/gif'),
    415,
  )
  const id = randomUUID()
  await query(
    'INSERT INTO draft_images(id,draft,mime,content) VALUES ($1,$2,$3,$4)',
    [id, draft, image, bytes],
  )
  return { id }
}

export async function previewImage(query, check, draft, id) {
  check(uuid.test(draft) && uuid.test(id), 404)
  const {
    rows: [file],
  } = await query(
    'SELECT mime,content FROM draft_images WHERE draft=$1 AND id=$2',
    [draft, id],
  )
  check(file, 404)
  return file
}

export function pruneImages(query) {
  return query(
    `DELETE FROM draft_images i WHERE created_at<now()-interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM bucko_workspace w
        WHERE (i.draft=$1 AND strpos((w.state->'mailDesign')::text,i.id::text)>0)
        OR EXISTS(SELECT 1 FROM jsonb_array_elements(w.state->'drafts') d
          WHERE (i.draft=$1 OR d->>'id'=i.draft::text)
          AND strpos(d->>'html','/api/draft-images/'||i.draft::text||'/'||i.id::text)>0))`,
    [library],
  )
}

// Only this draft and the workspace design library may supply embedded images.
export function inlineImages(draft) {
  const ids = new Map()
  const icons = new Map()
  function icon(key) {
    if (!socialIcons.has(key)) return ''
    if (!icons.has(key)) icons.set(key, randomUUID() + '@bucko.invalid')
    return (
      '<img src="cid:' +
      icons.get(key) +
      '" width="15" height="15" alt="" style="vertical-align:middle"> &nbsp;'
    )
  }
  function render(src, logo = false) {
    if (!src?.startsWith('/api/draft-images/')) return ''
    const [, , , owner, id, ...extra] = src.split('/')
    if (
      (owner !== draft && owner !== library) ||
      !uuid.test(id) ||
      extra.length
    )
      throw Error('Invalid image reference')
    if (!ids.has(id))
      ids.set(id, { owner, cid: randomUUID() + '@bucko.invalid' })
    if (ids.size > 20) throw Error('Too many images')
    return (
      '<img src="cid:' +
      ids.get(id).cid +
      '" alt="Bild" ' +
      (logo ? 'width="104" ' : '') +
      'style="max-width:100%;height:auto">'
    )
  }
  async function attachments(query) {
    let total = 0
    const parts = []
    for (const [id, { cid, owner }] of ids) {
      const {
        rows: [file],
      } = await query(
        'SELECT mime,content FROM draft_images WHERE draft=$1 AND id=$2',
        [owner, id],
      )
      if (!file || (total += file.content.length) > limit)
        throw Error('Missing or oversized image')
      parts.push({
        filename:
          'Bild-' +
          (parts.length + 1) +
          (file.mime === 'image/png'
            ? '.png'
            : file.mime === 'image/gif'
              ? '.gif'
              : '.jpg'),
        contentType: file.mime,
        content: file.content,
        contentDisposition: 'inline',
        cid,
      })
    }
    for (const [key, cid] of icons)
      parts.push({
        cid,
        filename: key + '.png',
        content: socialIcons.get(key),
        contentType: 'image/png',
        contentDisposition: 'inline',
      })
    return parts
  }
  return { render, attachments, icon }
}

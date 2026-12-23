import { randomUUID } from 'node:crypto'
import { imageInfo } from './media.mjs'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const limit = 6 * 1024 * 1024

export async function uploadImage(query, check, { draft, data }) {
  check(
    typeof draft === 'string' && uuid.test(draft) && typeof data === 'string',
  )
  check(data.length <= Math.ceil(limit / 3) * 4, 413)
  const bytes = Buffer.from(data, 'base64')
  const { image } = imageInfo(bytes)
  check(image === 'image/png' || image === 'image/jpeg', 415)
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
    "DELETE FROM draft_images i WHERE created_at<now()-interval '24 hours' AND NOT EXISTS (SELECT 1 FROM bucko_workspace w, jsonb_array_elements(w.state->'drafts') d WHERE d->>'id'=i.draft::text AND strpos(d->>'html','/api/draft-images/'||i.draft::text||'/'||i.id::text)>0)",
  )
}

// Only resolve Bucko references belonging to the very draft being sent.
export function inlineImages(draft) {
  const ids = new Map()
  function render(src) {
    if (!src?.startsWith('/api/draft-images/')) return ''
    const [, , , owner, id, ...extra] = src.split('/')
    if (owner !== draft || !uuid.test(id) || extra.length)
      throw Error('Invalid image reference')
    if (!ids.has(id)) ids.set(id, randomUUID() + '@bucko.invalid')
    if (ids.size > 20) throw Error('Too many images')
    return (
      '<img src="cid:' +
      ids.get(id) +
      '" alt="Bild" style="max-width:100%;height:auto">'
    )
  }
  async function attachments(query) {
    let total = 0
    const parts = []
    for (const [id, cid] of ids) {
      const {
        rows: [file],
      } = await query(
        'SELECT mime,content FROM draft_images WHERE draft=$1 AND id=$2',
        [draft, id],
      )
      if (!file || (total += file.content.length) > limit)
        throw Error('Missing or oversized image')
      parts.push({
        filename:
          'Bild-' +
          (parts.length + 1) +
          (file.mime === 'image/png' ? '.png' : '.jpg'),
        contentType: file.mime,
        content: file.content,
        contentDisposition: 'inline',
        cid,
      })
    }
    return parts
  }
  return { render, attachments }
}

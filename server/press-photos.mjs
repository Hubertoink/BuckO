import { createHash, randomUUID } from 'node:crypto'
import { readPressDocument } from './press.mjs'
import { withResizer, selectPhoto } from './material-photos.mjs'

// A PDF remains the original. Only one independently removable photograph
// is archived, with no embedded metadata or page decoration.
export async function savePressPhoto({
  file,
  bytes,
  artist,
  query,
  config,
  request,
  read = readPressDocument,
  resize = withResizer,
}) {
  const c = await config()
  const enabled = (now) =>
    !!c.key && now.key === c.key && now.epk?.sort !== false
  if (!enabled(c) || file.category !== 'bio' || !/\.pdf$/i.test(file.name))
    return
  const { photos } = await read(bytes, true)
  if (!photos.length) return
  const candidates = await resize(async (make) => {
    const ready = []
    for (const { width, height, data } of photos) {
      try {
        const png = Buffer.from(data, 'base64')
        ready.push({ width, height, png, thumbnail: await make(png) })
      } catch {}
    }
    return ready
  })
  if (!candidates.length || !enabled(await config())) return
  const picked = await selectPhoto(c, artist.name, candidates, request, true)
  if (!picked || !enabled(await config())) return
  const jpeg = await resize((make) => make(picked.png, 1800))
  const hash = createHash('sha256').update(jpeg).digest('hex')
  const { rows } = await query(
    `insert into band_materials(id,band,name,hash,category,mime,content,method,source)
     select $1,m.band,$2,$3,'photo','image/jpeg',$4,'ai','pdf:'||m.id::text
     from band_materials m, bucko_workspace w
     where m.id=$5 and m.band=$6 and m.category='bio' and w.id=1
     and w.state->'artists'->m.band->>'name'=$7
     and coalesce(w.state->'artists'->m.band->>'deleted','false')='false'
     on conflict (band,hash) do nothing returning id`,
    [
      randomUUID(),
      'Bandfoto – ' + file.name.slice(0, -4).slice(0, 210) + '.jpg',
      hash,
      jpeg,
      file.id,
      artist.group,
      artist.name,
    ],
  )
  return rows[0]?.id
}

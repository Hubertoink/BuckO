import { applications, pressInput, summarizePress } from './press.mjs'
import {eligibleThreads} from './booking-ai.mjs'
import { digest } from './organize.mjs'

// A derived profile never becomes a manual edit or a source for another run.
export function bioSource(b, items) {
  if (!b || b.deleted || b.press || b.group !== b.id) return
  const best = items
    .map((a) => ({ mail: a.id, text: pressInput(a.text) }))
    .filter((x) => x.text)
    .sort((a, b) => b.text.length - a.text.length || b.mail - a.mail)[0]
  if (!best) return
  return {
    ...best,
    key: digest(JSON.stringify([b.name, b.email, b.city, best.text])),
  }
}
const enabled = (c) =>
  !!(c.key && c.autoAI && c.artistAuto !== false && c.epk?.summary !== false)
export function bandBios({
  query,
  letters,
  config,
  runInteractive,
  request = fetch,
}) {
  let scanning = false
  let last = ''
  async function read(b, items, profiles = {}) {
    const src = bioSource(b, items)
    if (!src) return null
    const checked = profiles[b.id]?.find(
      (item) => item.scope === 'mail' && item.summary,
    )
    if (checked)
      return { status: 'ready', summary: checked.summary, mail: src.mail }
    if(profiles[b.id]?.some(item=>item.scope==='mail'))return {status:'empty',mail:src.mail}
    const {
      rows: [cached],
    } = await query(
      'select status,summary from artist_bios where band=$1 and input_key=$2',
      [b.id, src.key],
    )
    if (cached) return { ...cached, mail: src.mail }
    const settings=await config()
    const visible=eligibleThreads((await letters.catalogue()).threads,settings).some(t=>t.group.some(m=>m.id===src.mail))
    return visible&&enabled(settings)
      ? { status: 'pending', mail: src.mail }
      : null
  }
  async function scan(checked = {}) {
    if (scanning) return
    scanning = true
    try {
      const c = await config()
      if (!enabled(c)) {
        last = ''
        return
      }
      const {
        rows: [{ revision }],
      } = await query('select revision from bucko_workspace where id=1')
      const generation = letters.edition + ':' + revision
      if (last === generation) return
      const {
        rows: [{ artists }],
      } = await query(
        "select state->'artists' as artists from bucko_workspace where id=1",
      )
      const threads=eligibleThreads((await letters.catalogue()).threads,c)
      const { rows } = await query('select band,input_key from artist_bios')
      const known = new Map(rows.map((r) => [r.band, r.input_key]))
      for (const b of artists) {
        if (b.deleted || b.press || b.id !== b.group) continue
        if (
          checked[b.id]?.some((item) => item.scope === 'mail')
        )
          continue
        const src = bioSource(b, applications(b, threads))
        if (!src || src.key === known.get(b.id)) continue
        // Recheck permissions and the workspace between potentially slow calls.
        const current = await config()
        if (
          !enabled(current) ||
          letters.edition + ':' + revision !== generation
        )
          return
        const check = await query(
          'select 1 from bucko_workspace where id=1 and revision=$1',
          [revision],
        )
        if (!check.rowCount) return
        const lock = await query(
          "insert into artist_bios(band,input_key,status) values($1,$2,'running') on conflict(band) do update set input_key=excluded.input_key,status='running',summary=null where artist_bios.input_key<>excluded.input_key",
          [b.id, src.key],
        )
        if (!lock.rowCount) continue
        let summary = null,
          status = 'failed'
        try {
          summary = await runInteractive(() =>
            summarizePress(b, src.text, current, request),
          )
          status = summary ? 'ready' : 'empty'
        } catch {
          console.warn('Bandinfo unavailable for artist', b.id)
        }
        await query(
          'update artist_bios set status=$3,summary=$4 where band=$1 and input_key=$2',
          [b.id, src.key, status, summary],
        )
      }
      last = generation
    } catch {
      console.warn('Bandinfo scan unavailable')
    } finally {
      scanning = false
    }
  }
  async function forChat(artists, threads, profiles = {}) {
    const { rows } = await query(
      'select band,input_key,summary from artist_bios where summary is not null',
    )
    const { rows: files } = await query(
      "select distinct on (band) band,summary from band_materials where category='bio' and summary is not null order by band,created desc",
    )
    const bios = new Map(rows.map((r) => [r.band, r]))
    const press = new Map(files.map((r) => [r.band, r.summary]))
    for (const b of artists) {
      if (b.deleted || b.id !== b.group) continue
      const auto = bios.get(b.id)
      b.bandInfo = b.press?.summary || b.press?.text || press.get(b.id)
      b.bandInfo ||= profiles[b.id]?.find((item) => item.summary)?.summary
      if (
        !b.bandInfo &&
        auto &&
        bioSource(b, applications(b, threads))?.key === auto.input_key
      )
        b.bandInfo = auto.summary
    }
  }
  return { scan, read, forChat }
}

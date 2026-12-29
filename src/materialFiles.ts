import { unzipSync } from 'fflate'
import { useEffect, useState } from 'react'
import { api } from './Workspace'

export const groups = {
  photo: 'Bandfoto',
  logo: 'Logo',
  artwork: 'Artwork & Plakate',
  bio: 'Bandtext / EPK',
  rider: 'Technik & Rider',
  audio: 'Hörprobe',
  other: 'Sonstiges',
}
export type Category = keyof typeof groups
export type Material = {
  id: string
  hash?: string
  name: string
  size: number
  category: Category
  kinds?: Category[]
  mime: string
  excerpt: string
  links?: string[]
  summary?: string
  source?: string
  method: 'ai' | 'manual' | 'local' | 'fallback'
}
export const locationFor = (band: number, id: string) =>
  '/api/materials/' + band + '/' + id
export function useMaterials(band?: number) {
  const [items, set] = useState<Material[]>([])
  const [failure, fail] = useState(false)
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let active = true
    set([])
    fail(false)
    if (band !== undefined)
      api('materials/' + band)
        .then((r) => {
          if (active) set(r.items ?? [])
        })
        .catch(() => {
          if (active) fail(true)
        })
    return () => {
      active = false
    }
  }, [band, revision])
  return { items, set, failure, retry: () => refresh((n) => n + 1) }
}

const MB = 1024 * 1024
export async function expandFiles(files: File[]) {
  const entries: File[] = []
  const skipped: string[] = []
  let total = 0
  function include(path: string, size: number) {
    if (path.endsWith('/') || /(^|[\\/])(__MACOSX|\.|Thumbs\.db)/i.test(path))
      return false
    if (
      !size ||
      size > 32 * MB ||
      !/\.(png|jpe?g|gif|webp|svg|eps|tiff?|pdf|txt|md|docx?|rtf|odt|pptx?|xlsx?|csv|mp3|wav|flac|m4a|ogg|aac|aiff?|mp4|mov|webm)$/i.test(
        path,
      )
    ) {
      skipped.push(path)
      return false
    }
    total += size
    if (total > 150 * MB)
      throw Error('Bitte maximal 150 MB auf einmal auswählen.')
    return true
  }
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      if (file.size > 150 * MB) throw Error('ZIP ist größer als 150 MB.')
      const zip = unzipSync(new Uint8Array(await file.arrayBuffer()), {
        filter: (e) => include(e.name, e.originalSize),
      })
      for (const [path, data] of Object.entries(zip)) {
        entries.push(
          new File([new Uint8Array(data)], path.split(/[\\/]/).pop()!),
        )
      }
    } else if (include(file.name, file.size)) entries.push(file)
  }
  return { entries, skipped }
}

export async function uploadMaterial(band: number, file: File, ai: boolean) {
  const form = new FormData()
  form.append('file', file)
  form.append('ai', String(ai))
  if (ai && /\.(jpe?g|png|webp|gif)$/i.test(file.name)) {
    try {
      const image = await createImageBitmap(file)
      const scale = Math.min(1, 512 / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#888'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      image.close()
      const thumb = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.78),
      )
      if (thumb) form.append('thumbnail', thumb, 'preview.jpg')
    } catch {
      /* A file without a readable preview can still be archived. */
    }
  }
  const r = await fetch('/api/materials/' + band, {
    method: 'POST',
    body: form,
  })
  if (!r.ok) throw Error(String(r.status))
  return (await r.json()) as { item: Material; duplicate: boolean; photo?: string; photoFailed?: boolean }
}

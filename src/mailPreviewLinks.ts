export type Run = { text: string; url?: string; quoted?: boolean }

// A single preview card can link its thumbnail, title, author and domain
// separately. Keep the first meaningful caption, not the image filename.
function caption(text: string, url: string) {
  const label = text.trim()
  if (!label || /\.(?:jpg|jpeg|png|gif|webp|avif)$/i.test(label)) return 0
  if (/^(?:https?:\/\/|www\.)/i.test(label)) return 1
  const domain = url
    .split('/')[2]
    ?.toLowerCase()
    .replace(/^www\./, '')
  return label.toLowerCase().replace(/\/$/, '') === domain ? 1 : 2
}

export function collapsePreviewLinks(runs: Run[]): Run[] {
  const result: Run[] = []
  for (let i = 0; i < runs.length; i++) {
    const first = runs[i]
    const url = first.url
    if (!url) {
      result.push(first)
      continue
    }
    let best = first
    let score = caption(first.text, url)
    let preview = score < 2
    let last = i
    for (let j = i + 1; j < runs.length; j++) {
      const next = runs[j]
      if (!next.url && /^[\s\u200b]*$/.test(next.text)) continue
      if (next.url !== url || !!next.quoted !== !!first.quoted) break
      const value = caption(next.text, url)
      if (value < 2 || first.text.trim() === next.text.trim()) preview = true
      if (value > score) {
        best = next
        score = value
      }
      last = j
    }
    // Preserve separate descriptive links if there is no preview metadata.
    if (!preview) result.push(...runs.slice(i, last + 1))
    else result.push(best)
    i = last
  }
  return result
}

// Link plain text without re-rendering the editor or resetting its selection.
const pattern =
  /(?:https?:\/\/|www\.|(?:music\.)?youtube\.com\/|youtu\.be\/)[^\s<>"'«»]+|[\p{L}\d._%+'-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.[\p{L}]{2,}/giu

export function linkEditor(el: HTMLElement) {
  const sel = window.getSelection()
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  for (const node of nodes) {
    const wrapper = node.parentElement?.closest('a')
    if (!el.contains(node) || wrapper?.hasAttribute('data-block')) continue
    const text = node.data
    const pieces: Node[] = []
    let index = 0
    for (const match of text.matchAll(pattern)) {
      const raw = match[0].replace(/[,.!?;:)\]}»]+$/, '')
      const href =
        raw.includes('@') && !raw.includes('/')
          ? 'mailto:' + raw
          : /^https?:/i.test(raw)
            ? raw
            : 'https://' + raw
      if (!URL.canParse(href)) continue
      const u = new URL(href)
      if (u.username || u.password) continue
      if (index < match.index)
        pieces.push(document.createTextNode(text.slice(index, match.index)))
      const a = document.createElement('a')
      a.href = href
      a.textContent = raw
      pieces.push(a)
      index = match.index + raw.length
    }
    if (!index && !wrapper) continue
    if (index < text.length)
      pieces.push(document.createTextNode(text.slice(index)))
    if (
      wrapper &&
      pieces.length === 1 &&
      pieces[0] instanceof HTMLAnchorElement &&
      wrapper.href === pieces[0].href &&
      wrapper.textContent === text
    )
      continue
    const offset =
      sel?.isCollapsed && sel.anchorNode === node ? sel.anchorOffset : -1
    if (wrapper) wrapper.replaceWith(...wrapper.childNodes)
    node.replaceWith(...pieces)
    if (offset < 0 || !sel) continue
    let pos = 0
    for (const part of pieces) {
      const size = part.textContent?.length ?? 0
      if (offset <= pos + size) {
        const range = document.createRange()
        if (part instanceof HTMLAnchorElement && offset === pos + size)
          range.setStartAfter(part)
        else range.setStart(part.firstChild || part, offset - pos)
        range.collapse(true)
        sel.removeAllRanges()
        sel.addRange(range)
        break
      }
      pos += size
    }
  }
}

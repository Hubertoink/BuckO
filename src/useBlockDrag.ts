import { useEffect, useRef, type PointerEvent } from 'react'
import { blocks, type Block } from './mailDesign'

// Capture on the heading only so text selection and the block editor stay native.
export function useBlockDrag(
  parts: Block[],
  move: (from: number, to: number) => void,
) {
  const cancel = useRef<(() => void) | null>(null)
  const suppressClick = useRef(false)
  const drop = useRef(move)
  drop.current = move
  useEffect(() => () => cancel.current?.(), [parts])

  function start(e: PointerEvent<HTMLButtonElement>, from: number) {
    if (!e.isPrimary || e.button !== 0 || cancel.current) return
    suppressClick.current = false
    const handle: HTMLButtonElement = e.currentTarget
    const editor = handle.closest<HTMLElement>('.mdEdit')!
    const scroller =
      editor.scrollHeight > editor.clientHeight
        ? editor
        : editor.closest<HTMLElement>('.mailDesign')!
    const rows = Array.from(editor.querySelectorAll<HTMLElement>('.mdPart'))
    const { pointerId, clientX: startX, clientY: startY } = e
    let x = startX,
      y = startY,
      frame = 0,
      destination = from
    let marker: HTMLElement | undefined
    const ghost = document.createElement('div')
    ghost.className = 'mdDragGhost'
    ghost.setAttribute('aria-hidden', 'true')
    ghost.textContent =
      blocks[parts[from].kind] +
      (parts[from].text ? ' · ' + parts[from].text.slice(0, 100) : '')
    const listeners = new AbortController()
    const { signal } = listeners
    handle.setPointerCapture(pointerId)
    function position() {
      const bounds = scroller.getBoundingClientRect()
      const { left, right } = rows[0].getBoundingClientRect()
      const valid =
        x >= left - 12 &&
        x <= right + 12 &&
        y >= bounds.top &&
        y <= bounds.bottom
      const edge = 44
      const speed = !valid
        ? 0
        : Math.max(0, y - bounds.bottom + edge) -
          Math.max(0, bounds.top + edge - y)
      if (speed)
        scroller.scrollTop += Math.sign(speed) * Math.ceil(Math.abs(speed) / 3)
      ghost.style.transform =
        'translate3d(' +
        Math.min(x + 14, window.innerWidth - ghost.offsetWidth - 6) +
        'px,' +
        (y + 10) +
        'px,0)'
      let slot = rows.findIndex((row) => {
        const rect = row.getBoundingClientRect()
        return y < rect.top + rect.height / 2
      })
      if (slot < 0) slot = rows.length
      // Insertion slots still include the row we will remove on drop.
      destination = valid ? (slot > from ? slot - 1 : slot) : from
      const next = destination === from ? undefined : rows[destination]
      if (next !== marker) {
        if (marker) delete marker.dataset.insert
        marker = next
        if (marker)
          marker.dataset.insert = destination < from ? 'before' : 'after'
      }
    }
    function tick() {
      position()
      frame = requestAnimationFrame(tick)
    }
    function stop() {
      listeners.abort()
      cancelAnimationFrame(frame)
      ghost.remove()
      if (marker) delete marker.dataset.insert
      delete rows[from].dataset.dragging
      cancel.current = null
      if (handle.hasPointerCapture(pointerId))
        handle.releasePointerCapture(pointerId)
    }
    cancel.current = stop
    handle.addEventListener(
      'pointermove',
      (ev) => {
        if (ev.pointerId !== pointerId) return
        x = ev.clientX
        y = ev.clientY
        if (ghost.isConnected || Math.hypot(x - startX, y - startY) < 5) return
        suppressClick.current = true
        document.body.append(ghost)
        rows[from].dataset.dragging = 'true'
        tick()
      },
      { signal },
    )
    handle.addEventListener(
      'pointerup',
      (ev) => {
        if (ev.pointerId !== pointerId) return
        if (ghost.isConnected) {
          x = ev.clientX
          y = ev.clientY
          position()
        }
        stop()
        if (destination !== from) drop.current(from, destination)
      },
      { signal },
    )
    handle.addEventListener('lostpointercapture', stop, { signal })
    handle.addEventListener('pointercancel', stop, { signal })
    window.addEventListener('blur', stop, { signal })
    window.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'Escape') stop()
      },
      { signal },
    )
  }
  return { start, suppressClick }
}

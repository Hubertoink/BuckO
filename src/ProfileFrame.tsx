import { useLayoutEffect, useRef, type ReactNode } from 'react'

// Overlay the drag handle so the scrollable profile has no inset at either edge.
export function ProfileFrame({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null)
  const handle = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; top: number; ratio: number } | undefined>(
    undefined,
  )
  useLayoutEffect(() => {
    const pane = wrap.current!.querySelector('aside')!
    const thumb = handle.current!
    function update() {
      const { scrollHeight, clientHeight, scrollTop } = pane
      thumb.hidden = scrollHeight <= clientHeight
      if (thumb.hidden) return
      const height = Math.max(42, clientHeight ** 2 / scrollHeight)
      thumb.style.height = height + 'px'
      thumb.style.transform =
        'translateY(' +
        (scrollTop * (clientHeight - height)) / (scrollHeight - clientHeight) +
        'px)'
    }
    const observer = new ResizeObserver(update)
    observer.observe(pane)
    for (const child of pane.children) observer.observe(child)
    pane.addEventListener('scroll', update)
    update()
    return () => {
      pane.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [children])
  return (
    <div ref={wrap} className="profile">
      {children}
      <div
        ref={handle}
        className="profileThumb"
        aria-hidden="true"
        onPointerDown={(e) => {
          const pane = wrap.current!.querySelector('aside')!
          drag.current = {
            y: e.clientY,
            top: pane.scrollTop,
            ratio:
              (pane.scrollHeight - pane.clientHeight) /
              Math.max(1, pane.clientHeight - e.currentTarget.offsetHeight),
          }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (drag.current)
            wrap.current!.querySelector('aside')!.scrollTop =
              drag.current.top +
              (e.clientY - drag.current.y) * drag.current.ratio
        }}
        onLostPointerCapture={() => {
          drag.current = undefined
        }}
      />
    </div>
  )
}

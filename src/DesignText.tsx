import { useLayoutEffect, useRef, useState } from 'react'
import { type Block, formattedText } from './mailDesign'
import { FormatButtons, activeFormats } from './FormatButtons'

export type TextTarget = {
  element: HTMLDivElement
  insert: (value: string) => void
}

export function DesignText({
  block,
  update,
  focus,
}: {
  block: Block
  update: (p: Partial<Block>) => void
  focus: (target: TextTarget) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const range = useRef<Range | null>(null)
  const last = useRef<string | undefined>(undefined)
  const [pressed, mark] = useState<string[]>([])
  useLayoutEffect(() => {
    // Avoid replacing the editable DOM on every keystroke (caret and undo).
    const html = formattedText(block)
    if (last.current !== html) {
      ref.current!.innerHTML = html
      range.current = null
      last.current = html
    }
  }, [block])
  function remember() {
    const el = ref.current
    const selection = window.getSelection()
    if (!el || !selection?.rangeCount) return
    const current = selection.getRangeAt(0)
    if (!el.contains(current.commonAncestorContainer)) return
    range.current = current.cloneRange()
    mark(activeFormats())
  }
  function capture() {
    const el = ref.current!
    const rich = formattedText({ kind: 'text', rich: el.innerHTML })
    if (rich !== last.current) {
      last.current = rich
      update({ text: el.innerText, rich })
    }
    remember()
  }
  function command(cmd: string, value?: string) {
    const el = ref.current!
    const sel = window.getSelection()
    const saved = range.current
    el.focus()
    if (sel && saved && el.contains(saved.commonAncestorContainer)) {
      sel.removeAllRanges()
      sel.addRange(saved)
    }
    document.execCommand(cmd, false, value)
    capture()
  }
  return (
    <div className="mdRich">
      <div
        className="formatBar flex"
        role="toolbar"
        aria-label="Textformatierung"
      >
        <FormatButtons format={command} pressed={pressed} />
      </div>
      <div
        className="mdText"
        ref={ref}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Text des Bausteins"
        onFocus={(e) =>
          focus({
            element: e.currentTarget,
            insert: (value) => command('insertText', value),
          })
        }
        onKeyUp={remember}
        onMouseUp={remember}
        onBlur={remember}
        onInput={capture}
        onDrop={(e) => e.preventDefault()}
        onPaste={(e) => {
          e.preventDefault()
          document.execCommand(
            'insertText',
            false,
            e.clipboardData.getData('text/plain'),
          )
        }}
      />
    </div>
  )
}

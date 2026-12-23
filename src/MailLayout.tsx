import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { FileText, PanelsTopLeft, ImageOff, Sun, Moon } from 'lucide-react'
import { api } from './Workspace'

type Block = {
  tag: string
  children?: (Block | string)[]
  classes?: string
  style?: string
  href?: string
  part?: number
  alt?: string
} & Partial<
  Record<
    | 'bgcolor'
    | 'color'
    | 'align'
    | 'valign'
    | 'width'
    | 'height'
    | 'cellpadding'
    | 'cellspacing'
    | 'colspan'
    | 'rowspan'
    | 'border'
    | 'dir',
    string
  >
>
type Layout = { root: Block; css: string; auto: boolean; external: boolean }

const tags = new Set(
  'div p span a img br hr table tbody thead tfoot tr th td caption h1 h2 h3 h4 h5 h6 blockquote center b strong em i font u s sub sup small pre code ul ol li section header footer main article'.split(
    ' ',
  ),
)
const property =
  /^(?:background-color|color|font-(?:size|weight|style|family)|line-height|letter-spacing|text-(?:align|transform|decoration(?:-line)?)|vertical-align|border(?:-(?:top|right|bottom|left))?-(?:width|style|color)|border-(?:collapse|spacing|(?:top|bottom)-(?:left|right)-radius)|(?:padding|margin)-(?:left|right|top|bottom)|(?:max-)?width|height|white-space|display|word-break|list-style-type)$/
function apply(el: HTMLElement, source: CSSStyleDeclaration) {
  for (const key of Array.from(source)) {
    if (!property.test(key)) continue
    const val = source.getPropertyValue(key)
    if (
      val.length > 160 ||
      /[\\@]|(?:url|var|attr|env|image|calc|expression)\s*\(/i.test(val)
    )
      continue
    if (key === 'display' && !/^(inline|block|inline-block|none)$/.test(val))
      continue
    if (key === 'white-space' && val === 'nowrap') continue
    el.style.setProperty(key, val)
  }
}
const base =
  ':host{display:block;contain:layout paint style;isolation:isolate;overflow:auto;background:white;color:#1c1c21;color-scheme:light;font:15px/1.5 Arial,sans-serif;overflow-wrap:anywhere;white-space:normal;text-align:left} *{box-sizing:border-box;max-width:100%;} table{margin-inline:auto;max-width:100%!important}img{height:auto;max-width:100%!important}pre{white-space:pre-wrap} a[href]{color:#344bb8} a:focus-visible{outline:2px solid currentColor;outline-offset:2px}'
// Render only reconstructed elements. The detached CSS parser never attaches
// the supplied stylesheets, selectors, attributes or markup to the document.
function draw(
  layout: Layout,
  id: number,
  write: ((email: string) => void) | null,
) {
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(layout.css)
  const rules = Array.from(sheet.cssRules)
    .filter(
      (r): r is CSSStyleRule =>
        r instanceof CSSStyleRule &&
        r.selectorText.length < 120 &&
        /^[\w., *-]+$/.test(r.selectorText) &&
        r.selectorText.trim().split(/\s+/).length <= 5,
    )
    .slice(0, 100)
  const scratch = document.createElement('span').style
  const container = document.createElement('div')
  function render(parent: HTMLElement, b: Block | string) {
    if (typeof b === 'string') {
      parent.append(b)
      return
    }
    const el = document.createElement(tags.has(b.tag) ? b.tag : 'div')
    parent.append(el)
    if (b.classes) el.className = b.classes
    if (el instanceof HTMLAnchorElement && b.href) {
      if (/^https?:\/\//i.test(b.href)) {
        el.href = b.href
        el.target = '_blank'
        el.rel = 'noopener noreferrer'
        el.title = b.href
      } else if (
        /^mailto:[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(b.href)
      ) {
        const address = b.href.slice(7)
        el.href = 'mailto:' + address.replaceAll('%', '%25')
        if (write)
          el.onclick = (e) => {
            e.preventDefault()
            write(address)
          }
      }
    }
    if (el instanceof HTMLImageElement && Number.isInteger(b.part)) {
      el.src = '/api/files/' + id + '/' + b.part + '/preview'
      el.alt = b.alt || ''
    }
    for (const key of [
      'cellspacing',
      'cellpadding',
      'colspan',
      'rowspan',
      'border',
      'width',
      'height',
    ] as const) {
      const val = b[key]
      if (val && /^\d{1,3}%?$/.test(val)) el.setAttribute(key, val)
    }
    if (b.width && /^\d{1,3}%?$/.test(b.width) && el.tagName === 'TABLE')
      el.style.width = b.width + (b.width.endsWith('%') ? '' : 'px')
    if (b.dir === 'rtl' || b.dir === 'ltr') el.dir = b.dir
    if (b.align && /^(left|right|center|justify)$/i.test(b.align))
      el.setAttribute('align', b.align)
    if (b.valign) el.style.verticalAlign = b.valign
    if (b.bgcolor) el.style.backgroundColor = b.bgcolor
    if (b.color) el.style.color = b.color
    for (const r of rules)
      if (
        el.matches(r.selectorText) ||
        (b.tag === 'body' && r.selectorText === 'body')
      )
        apply(el, r.style)
    if (b.style) {
      scratch.cssText = b.style
      apply(el, scratch)
    }
    for (const child of b.children || []) render(el, child)
    // An inner fixed-width newsletter table must not dictate the width of
    // the outer wrapper. Leave genuine multi-column tables on auto layout.
    if (
      el instanceof HTMLTableElement &&
      el.style.width &&
      Array.from(el.rows).every((row) => row.cells.length <= 1)
    ) {
      el.style.tableLayout = 'fixed'
    }
  }
  render(container, layout.root)
  // Light and dark logo images often carry identical fallback text.
  for (const anchor of container.querySelectorAll<HTMLAnchorElement>(
    'a.logo',
  )) {
    const parts = Array.from(anchor.childNodes)
      .map((n) => n.textContent?.trim())
      .filter(Boolean)
    if (
      !anchor.childElementCount &&
      parts.length &&
      new Set(parts).size === 1
    ) {
      anchor.textContent = parts[0]!
      anchor.style.font = 'italic 750 24px/1.2 Arial,sans-serif'
    }
  }
  return container
}
// Read source colors once before any writes. Keep photos and colored
// surfaces (e.g. CTA buttons) in their original palette.
function dim(container: HTMLElement) {
  function rgb(value: string) {
    return /^rgb\(/.test(value) ? value.match(/\d+/g)?.map(Number) : undefined
  }
  const muted = new Set<Element>()
  const edits: [HTMLElement, string, string][] = []
  for (const el of [
    container,
    ...container.querySelectorAll<HTMLElement>('*'),
  ]) {
    const s = getComputedStyle(el)
    const bg = rgb(s.backgroundColor)
    const light =
      bg && Math.min(...bg) >= 218 && Math.max(...bg) - Math.min(...bg) < 24
    if (!light && (bg || (el !== container && !muted.has(el.parentElement!))))
      continue
    muted.add(el)
    if (light || el === container)
      edits.push([
        el,
        'background-color',
        bg?.[0] === 255 ? '#262629' : '#202023',
      ])
    const fg = rgb(s.color)
    if (fg && fg[0] * 0.3 + fg[1] * 0.6 + fg[2] * 0.1 < 148) {
      edits.push([
        el,
        'color',
        Math.max(...fg) - Math.min(...fg) > 45 || el.closest('a[href]')
          ? '#aabaff'
          : fg[0] > 80
            ? '#c5c5ce'
            : '#f4f4f5',
      ])
    }
    for (const side of ['top', 'right', 'bottom', 'left']) {
      const prop = 'border-' + side + '-color'
      const border = rgb(s.getPropertyValue(prop))
      if (border && Math.min(...border) > 200) edits.push([el, prop, '#414145'])
    }
  }
  for (const [el, key, value] of edits) el.style.setProperty(key, value)
}
// Share the per-letter preference between the reader and original-mail dialog.
// Store only the view choice, never the message or the sender.
const sessionViews = new Map<string, string>()
function subscribeViews(refresh: () => void) {
  window.addEventListener('bucko:mail-view', refresh)
  window.addEventListener('storage', refresh)
  return () => {
    window.removeEventListener('bucko:mail-view', refresh)
    window.removeEventListener('storage', refresh)
  }
}
function useMailView(id: number, automatic: boolean) {
  const key = 'bucko.mailView.' + id
  const preference = useSyncExternalStore(subscribeViews, () => {
    try {
      return sessionViews.get(key) ?? localStorage.getItem(key)
    } catch {
      return sessionViews.get(key)
    }
  })
  const rich = preference ? preference === 'html' : automatic
  function toggle() {
    const next = rich ? 'text' : 'html'
    try {
      localStorage.setItem(key, next)
      sessionViews.delete(key)
    } catch {
      sessionViews.set(key, next)
    }
    window.dispatchEvent(new Event('bucko:mail-view'))
  }
  return { rich, toggle }
}

export function MailLayout({
  id,
  children,
  write,
}: {
  id: number
  children: ReactNode
  write: ((email: string) => void) | null
}) {
  const ref = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<Layout>()
  const { rich, toggle } = useMailView(id, layout?.auto ?? false)
  const writeRef = useRef(write)
  useLayoutEffect(() => {
    writeRef.current = write
  }, [write])
  const [dark, setDark] = useState(true)
  const palette = dark ? 'Originalfarben anzeigen' : 'Dunkle Ansicht anzeigen'
  useEffect(() => {
    let active = true
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        watch.disconnect()
        api('letters/' + id + '/layout')
          .then(({ layout }) => {
            if (active && layout) {
              setLayout(layout)
            }
          })
          .catch(() => {})
      },
      { rootMargin: '100px' },
    )
    watch.observe(ref.current!)
    return () => {
      active = false
      watch.disconnect()
    }
  }, [id])
  useLayoutEffect(() => {
    const el = slot.current
    if (!el || !layout || !rich) return
    try {
      const shadow = el.shadowRoot || el.attachShadow({ mode: 'open' })
      const styles = document.createElement('style')
      styles.textContent = base
      const content = draw(
        layout,
        id,
        writeRef.current ? (email) => writeRef.current?.(email) : null,
      )
      shadow.replaceChildren(styles, content)
      if (dark) dim(content)
    } catch {
      setLayout(undefined)
    }
  }, [layout, rich, id, dark])
  return (
    <div ref={ref}>
      {layout && (
        <div className="mailViewTools">
          <button type="button" onClick={toggle}>
            {rich ? <FileText /> : <PanelsTopLeft />}
            {rich ? 'Textansicht' : 'HTML-Ansicht'}
          </button>
          {rich && (
            <button
              type="button"
              aria-label={palette}
              title={palette}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          )}
          {rich && layout.external && (
            <span>
              <ImageOff />
              Externe Bilder blockiert
            </span>
          )}
        </div>
      )}
      {rich && layout ? (
        <div
          ref={slot}
          className="mailLayout"
          role="region"
          aria-label="HTML-Ansicht der E-Mail"
        />
      ) : (
        children
      )}
    </div>
  )
}

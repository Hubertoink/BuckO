import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
  type ReactNode,
} from 'react'
import { Popper } from '@mui/material'
import {
  CalendarDays,
  FileText,
  Tags,
  ArrowLeft,
  ChevronRight,
  Globe,
  Mail,
  Music2,
  ContactRound,
  PanelsTopLeft,
} from 'lucide-react'
import { bandLinks, site, useLetters } from './Correspondence'
import { live } from './mode'
import { useDB, type Band, type Slot, pretty, kinds } from './data'

type Command = { range: Range; term: string; artist?: number }
type Item = {
  title: string
  detail: string
  icon: ReactNode
  artist?: number
  action?: string
  value?: string
}
const clean = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\d]/gu, '')

// Keep the editable selection intact while the user navigates the menu.
// Only replace the slash command, never the surrounding mail or its formatting.
function commandAtCaret(editor: HTMLElement): Command | undefined {
  const sel = window.getSelection()
  if (!sel?.isCollapsed || !sel.rangeCount) return
  const range = sel.getRangeAt(0).cloneRange()
  const node = range.startContainer
  if (node.nodeType !== Node.TEXT_NODE || !editor.contains(node)) return
  const prefix = node.textContent?.slice(0, range.startOffset) ?? ''
  const match = prefix.match(/(?:^|\s)\/([^/\n]{0,80})$/u)
  if (!match) return
  range.setStart(node, range.startOffset - match[1].length - 1)
  return { range, term: match[1] }
}

function bandFields(
  b: Band,
  artists: Band[],
  events: Slot[],
  catalog: ReturnType<typeof useLetters.getState>,
) {
  const options: Item[] = []
  if (b.email)
    options.push({
      title: 'E-Mail',
      detail: b.email,
      icon: <Mail />,
      value: b.email,
    })
  const { links } = bandLinks(b, artists, catalog)
  const urls = new Set<string>()
  if (b.website && site(b.website)) urls.add(new URL(b.website).href)
  for (const url of links.keys()) urls.add(new URL(url).href)
  for (const url of urls) {
    const service = site(url)
    if (!service) continue
    const Glyph = service.brand?.[2] ?? Globe
    options.push({
      title: service.brand?.[1] ?? service.host,
      detail: url,
      icon: <Glyph style={{ color: service.brand?.[3] }} />,
      value: url,
    })
  }
  if (options.length > 1) {
    const parts = options.map((x) => x.title)
    const value = [b.name, ...options.map((x) => x.value)].join('\n')
    options.push({
      title: 'Alles zusammen',
      detail: parts.join(' · '),
      icon: <ContactRound />,
      value,
    })
  }
  options.push({
    title: 'Bandname',
    detail: b.name,
    icon: <Music2 />,
    value: b.name,
  })
  function add(title: string, value: string, icon: ReactNode) {
    if (value?.trim()) options.push({ title, detail: value, icon, value })
  }
  const info = [b.name, ...b.bandTags, b.city].filter(Boolean).join(' · ')
  if (info !== b.name) add('Bandprofil', info, <Music2 />)
  for (const event of events) {
    if (event.band === b.id)
      add(
        kinds[event.kind],
        pretty(event.date) + ', ' + event.time + ' Uhr',
        <CalendarDays />,
      )
  }
  if (!live && b.song)
    add('Single', '„' + b.song + '“ von ' + b.name, <Music2 />)
  add('Mailauszug', b.body.split('\n')[2] || b.subject, <FileText />)
  for (const tag of b.mailTags) add('Mail-Genre', tag, <Tags />)
  return options
}

export function useBandInsert(
  input: RefObject<HTMLDivElement | null>,
  replace: (range: Range, value: string) => void,
  design: (key: string, range: Range) => void,
) {
  const [command, set] = useState<Command>()
  const [index, focus] = useState(0)
  const menu = useRef<HTMLDivElement>(null)
  const artists = useDB((s) => s.artists)
  const catalog = useLetters()
  const events = useDB((s) => s.events)
  const band =
    command?.artist === undefined ? undefined : artists[command.artist]
  function update(next?: Command) {
    set(next)
    focus(0)
  }
  function cancel() {
    update()
  }
  function read() {
    update(input.current ? commandAtCaret(input.current) : undefined)
  }
  const items: Item[] = []
  if (command) {
    if (band && !band.deleted)
      items.push(...bandFields(band, artists, events, catalog))
    else {
      const term = clean(command.term.replace(/^band(?:\s+|$)/i, ''))
      for (const b of artists) {
        if (b.deleted || b.group !== b.id || !clean(b.name).includes(term))
          continue
        items.push({
          title: b.name,
          detail: b.email || b.city,
          icon: <Music2 />,
          artist: b.id,
        })
      }
      items.sort(
        (a, b) =>
          Number(clean(b.title).startsWith(term)) -
            Number(clean(a.title).startsWith(term)) ||
          a.title.localeCompare(b.title, 'de'),
      )
      const tools = Object.entries({
        vorlage: 'Vorlage einsetzen',
        signatur: 'Signatur auswählen',
        termin: 'Konzertkarte einfügen',
        button: 'Link als Button',
        bild: 'Bild auswählen',
        linie: 'Trennlinie',
        band: 'Bandinfos auswählen',
      })
        .filter(([key]) => key.startsWith(clean(command.term)))
        .map(([action, detail]) => ({
          title: '/' + action,
          detail,
          action,
          icon: <PanelsTopLeft />,
        }))
      if (command.term) items.unshift(...tools)
      else items.push(...tools)
    }
  }
  useLayoutEffect(() => {
    menu.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [command, index])
  function choose(item: Item) {
    if (!command) return
    if (item.action === 'band') {
      replace(command.range, '/band ')
      read()
      return
    }
    if (item.action) {
      const range = command.range
      cancel()
      design(item.action, range)
      return
    }
    if (item.artist !== undefined)
      return update({ ...command, artist: item.artist })
    if (item.value && input.current?.contains(command.range.startContainer)) {
      const { range } = command
      const next = range.endContainer.textContent?.charAt(range.endOffset) ?? ''
      replace(range, item.value + (/[\p{L}\p{N}]/u.test(next) ? ' ' : ''))
    }
    cancel()
  }
  function back() {
    if (command) update({ ...command, artist: undefined })
  }
  function keyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!command || e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      cancel()
    } else if (band && (e.key === 'ArrowLeft' || e.key === 'Backspace')) {
      e.preventDefault()
      back()
    } else if (
      items.length &&
      ['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key) &&
      !e.shiftKey
    ) {
      e.preventDefault()
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp')
        focus(
          (index + (e.key === 'ArrowUp' ? -1 : 1) + items.length) %
            items.length,
        )
      else choose(items[index] ?? items[0])
    } else if (
      ['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter', 'Tab'].includes(e.key)
    )
      cancel()
  }
  const popup = command && (
    <Popper
      open
      placement="bottom-start"
      sx={{ zIndex: 1400 }}
      anchorEl={{
        getBoundingClientRect: () => command.range.getBoundingClientRect(),
        contextElement: input.current ?? undefined,
      }}
      modifiers={[
        { name: 'offset', options: { offset: [0, 6] } },
        { name: 'preventOverflow', options: { padding: 12 } },
      ]}
    >
      <div className="bandInsert" onMouseDown={(e) => e.preventDefault()}>
        <div className="bandInsertTitle flex">
          {band && (
            <button type="button" aria-label="Zur Bandauswahl" onClick={back}>
              <ArrowLeft />
            </button>
          )}
          <strong>{band?.name ?? 'Band einfügen'}</strong>
          <span className="grow" />
          <kbd>↑ ↓</kbd>
          <kbd>↵</kbd>
        </div>
        <div
          role="listbox"
          aria-label={band ? 'Bandinfos' : 'Bands'}
          ref={menu}
          id="bandChoices"
        >
          {items.map((item, i) => (
            <button
              type="button"
              key={i}
              id={'bandChoice' + i}
              role="option"
              aria-selected={index === i}
              className="flex"
              title={item.detail}
              onMouseMove={() => focus(i)}
              onClick={() => choose(item)}
            >
              {item.icon}
              <span className="grow">
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
              </span>
              {item.artist !== undefined && <ChevronRight />}
            </button>
          ))}
          {!items.length && <div className="noBands">Keine passende Band</div>}
        </div>
      </div>
    </Popper>
  )
  return {
    popup,
    read,
    cancel,
    keyDown,
    active: command && items.length ? 'bandChoice' + index : undefined,
  }
}

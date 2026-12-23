import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Popper } from '@mui/material'
import { Mail, BookUser } from 'lucide-react'
import { useLetters } from './Correspondence'
import { useContacts } from './Contacts'
import { useDB, type Band } from './data'
import { useServer } from './Workspace'

type Choice = {
  email: string
  name: string
  source: string
  score: number
  stamp: string
}
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, '')

function useMatches(b: Band, term: string | null) {
  const { contacts } = useContacts()
  const threads = useLetters((s) => s.threads)
  const artists = useDB((s) => s.artists)
  const user = useServer((s) => s.config?.user?.toLowerCase())
  if (term === null) return []
  const needle = norm(term)
  const name = norm(b.name)
  const found = new Map<string, Choice>()
  const own = new Set(
    threads.flatMap((t) =>
      t.messages.filter((m) => m.sent).map((m) => m.email?.toLowerCase()),
    ),
  )
  if (user) own.add(user)
  const ids = new Set(
    artists.filter((x) => x.group === b.group).map((x) => x.receivedId),
  )
  function add(
    address: string,
    sender: string,
    source: string,
    related: boolean,
    stamp = '',
    context = '',
  ) {
    const email = address.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+$/.test(email) || own.has(email)) return
    const label =
      sender?.trim().toLowerCase() === email ||
      (!stamp && sender === b.name && sender !== b.contactName)
        ? ''
        : sender?.trim() || ''
    const direct = norm(label + ' ' + email)
    const description = norm(source + ' ' + context)
    const match =
      !!name && (direct.includes(name) || description.includes(name))
    if (
      needle &&
      !direct.includes(needle) &&
      !description.includes(needle) &&
      !((match || related) && name.includes(needle))
    )
      return
    const score =
      (related ||
      email === b.email?.toLowerCase() ||
      email === b.originalEmail?.toLowerCase()
        ? 100
        : match
          ? 60
          : 0) +
      (needle && direct.includes(needle) ? 40 : 0) +
      (label ? 12 : 0) +
      (source === 'Kontakt' ? 4 : 0)
    const old = found.get(email)
    if (
      !old ||
      score > old.score ||
      (score === old.score && stamp > old.stamp)
    ) {
      found.set(email, {
        email,
        name: label || old?.name || '',
        source,
        score,
        stamp,
      })
    } else if (!old.name) old.name = label
  }
  for (const t of threads) {
    const linked = t.messages.some(
      (m) => m.id === b.sourceThread || (!!m.inbound && ids.has(m.inbound)),
    )
    for (const m of t.messages) {
      const context = m.preview || ''
      if (!m.sent)
        add(
          m.email,
          m.sender,
          m.subject || 'Posteingang',
          linked,
          m.stamp,
          context,
        )
      else
        for (const [i, email] of (m.toList?.length
          ? m.toList
          : [m.to]
        ).entries()) {
          if (email)
            add(
              email,
              i === 0 ? m.recipientName : '',
              m.subject || 'Gesendet',
              linked,
              m.stamp,
              context,
            )
        }
      for (const email of m.ccList ?? m.otherRecipients ?? [])
        add(email, '', m.subject || 'Cc', false, m.stamp, context)
    }
  }
  for (const c of contacts)
    add(c.email, c.sender, c.name, c.email === b.email && !!b.email)
  return [...found.values()].sort(
    (a, b) =>
      b.score - a.score ||
      b.stamp.localeCompare(a.stamp) ||
      a.email.localeCompare(b.email),
  )
}

type Field = 'name' | 'email'
export function BandContactFields({
  band,
  name,
  email,
  set,
  address,
}: {
  band: Band
  name: string
  email: string
  set: (v: string) => void
  address: (v: string) => void
}) {
  const [search, show] = useState<{
    field: Field
    term: string
    anchor: HTMLInputElement
  } | null>(null)
  const [index, highlight] = useState(0)
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  const matches = useMatches(band, search?.term ?? null)
  const results =
    search?.field === 'name' ? matches.filter((c) => c.name) : matches
  const active = Math.min(index, results.length - 1)
  useLayoutEffect(() => {
    menu.current
      ?.querySelector('[aria-selected=true]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [search, active])
  function choose(c: Choice) {
    if (!search) return
    if (search.field === 'email' || !email.trim()) address(c.email)
    if (c.name && (search.field === 'name' || !name.trim()))
      set(c.name.slice(0, 120))
    show(null)
    search.anchor.focus()
  }
  function field(
    key: Field,
    label: string,
    value: string,
    change: (s: string) => void,
  ) {
    const open = search?.field === key
    function begin(anchor: HTMLInputElement, term = '') {
      highlight(0)
      show({ anchor, field: key, term })
    }
    return (
      <div className="bandLookupRow">
        <label htmlFor={id + key}>{label}</label>
        <span className="bandLookup">
          <input
            id={id + key}
            type={key === 'email' && !open ? 'email' : 'text'}
            autoFocus={key === 'name'}
            autoComplete="off"
            maxLength={key === 'email' ? 254 : 120}
            value={open ? '/' + search.term : value}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-controls={open ? id : undefined}
            aria-activedescendant={
              open && active >= 0 ? id + active : undefined
            }
            onBlur={() => {
              if (open) show(null)
            }}
            onChange={(e) => {
              const v = e.target.value
              if (v.startsWith('/')) begin(e.currentTarget, v.slice(1))
              else if (open) show(null)
              else change(v)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (!open && e.key === '/' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault()
                begin(e.currentTarget)
                return
              }
              if (
                !open ||
                !['ArrowDown', 'ArrowUp', 'Escape', 'Enter'].includes(e.key)
              )
                return
              e.preventDefault()
              e.stopPropagation()
              if (e.key === 'Escape') show(null)
              else if (e.key === 'Enter') {
                if (results[active]) choose(results[active])
              } else if (results.length)
                highlight(
                  (active + results.length + (e.key === 'ArrowDown' ? 1 : -1)) %
                    results.length,
                )
            }}
          />
          <button
            type="button"
            title="Kontakte und Mails durchsuchen"
            aria-label={label + ' suchen'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              const input = e.currentTarget
                .previousElementSibling as HTMLInputElement
              input.focus()
              if (open) show(null)
              else begin(input)
            }}
          >
            /
          </button>
        </span>
      </div>
    )
  }
  return (
    <>
      {field('name', 'Ansprechperson', name, set)}
      {field('email', 'E-Mail', email, address)}
      {search && (
        <Popper
          open
          anchorEl={search.anchor}
          placement="bottom-start"
          style={{ zIndex: 1500, width: search.anchor.offsetWidth }}
          modifiers={[
            { name: 'offset', options: { offset: [0, 5] } },
            { name: 'preventOverflow', options: { padding: 10 } },
          ]}
        >
          <div
            className="contactMatches"
            id={id}
            role="listbox"
            aria-label="Kontakte und Mails"
            ref={menu}
            onMouseDown={(e) => e.preventDefault()}
          >
            {results.map((c, i) => (
              <div
                key={c.email}
                id={id + i}
                role="option"
                aria-selected={i === active}
                onClick={() => choose(c)}
              >
                {c.stamp ? <Mail /> : <BookUser />}
                <div>
                  <strong>{c.name || c.email}</strong>
                  {c.name && <span>{c.email}</span>}
                  <small>{c.source}</small>
                </div>
              </div>
            ))}
            {!results.length && <p>Kein passender Kontakt gefunden.</p>}
          </div>
        </Popper>
      )}
    </>
  )
}

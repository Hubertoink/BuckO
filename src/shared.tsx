import { Dialog } from '@mui/material'
import { useState, type ReactNode } from 'react'
import { Star, ChevronDown, Check, X, Search } from 'lucide-react'
import { colors, states, useDB, type Band } from './data'
export function ClearSearch({ clear }: { clear: () => void }) {
  return (
    <button
      type="button"
      className="clearSearch"
      title="Suchtext löschen"
      aria-label="Suchtext löschen"
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => {
        e.currentTarget.parentElement?.querySelector('input')?.focus()
        clear()
      }}
    >
      <X />
    </button>
  )
}

export function SearchBox({
  value,
  change,
  placeholder,
  autoFocus = false,
  type = 'text',
}: {
  value: string
  change: (s: string) => void
  placeholder: string
  autoFocus?: boolean
  type?: 'search' | 'text'
}) {
  return (
    <div className="lookup">
      <Search />
      <input
        autoFocus={autoFocus}
        type={type}
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && <ClearSearch clear={() => change('')} />}
    </div>
  )
}

export function WindowClose({
  run,
  label = 'Schließen',
}: {
  run: () => void
  label?: string
}) {
  return (
    <div className="close">
      <button
        type="button"
        className="icon windowClose"
        title={label}
        aria-label={label}
        onClick={run}
      >
        <X />
      </button>
    </div>
  )
}

export function Icon({
  label,
  children,
  run,
  active = false,
}: {
  label: string
  children: ReactNode
  run: () => void
  active?: boolean
}) {
  return (
    <button
      aria-label={label}
      title={label}
      className={'icon ' + (active ? 'active' : '')}
      onClick={run}
    >
      {children}
    </button>
  )
}
export function Rating({ b }: { b: Band }) {
  const patch = useDB((s) => s.patch)
  return (
    <div className="rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          title={n + ' Sterne'}
          aria-label={n + ' Sterne'}
          onClick={() => patch(b.id, { rating: n === b.rating ? 0 : n })}
        >
          <Star
            fill={n <= b.rating ? 'currentColor' : 'none'}
            className={n <= b.rating ? 'orange' : ''}
          />
        </button>
      ))}
    </div>
  )
}
export function Tag({ value }: { value: number }) {
  return (
    <span className="tag" style={{ color: colors[value] }}>
      <i />
      {states[value]}
    </span>
  )
}
export function Status({ b }: { b: Band }) {
  const patch = useDB((s) => s.patch)
  const [confirming, show] = useState(false)
  const change = (status: number) =>
    patch(b.id, { status }, states[b.status] + ' → ' + states[status])
  return (
    <>
      <label className="status">
        <Tag value={b.status} />
        <ChevronDown />
        <select
          value={b.status}
          aria-label="Booking-Status"
          onChange={(e) => {
            const status = Number(e.target.value)
            if (status === 6) show(true)
            else change(status)
          }}
        >
          {states.map((s, i) => (
            <option value={i} key={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <Dialog
        open={confirming}
        onClose={() => show(false)}
        fullWidth
        maxWidth="xs"
        className="dialog slotDecision"
        aria-labelledby="booking-decision"
      >
        <div className="form">
          <h2 id="booking-decision">Booking zusagen?</h2>
          <p>
            <strong>{b.name}</strong> erhält den Status „Zugesagt“. Die
            Kalendertermine bleiben unverändert. Es wird keine E-Mail
            verschickt.
          </p>
          <div className="flex bottom">
            <button
              className="btn"
              type="button"
              autoFocus
              onClick={() => show(false)}
            >
              Abbrechen
            </button>
            <button
              className="btn primary"
              type="button"
              onClick={() => {
                show(false)
                change(6)
              }}
            >
              <Check />
              Booking zusagen
            </button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
export type MailCount = { unread: number; total: number }
export function countDescription(count?: MailCount) {
  return (count?.unread ?? 0) + ' ungelesen, ' + (count?.total ?? 0) + ' gesamt'
}
export function MailCounter({ count }: { count?: MailCount }) {
  return (
    <small
      className="mailCounter"
      aria-hidden="true"
      title={countDescription(count)}
    >
      <b className={count?.unread ? 'hasUnread' : ''}>{count?.unread ?? 0}</b> /{' '}
      {count?.total ?? 0}
    </small>
  )
}
export function Menu({
  title,
  items,
  counts,
  label,
}: {
  title: ReactNode
  items: [string, () => void, boolean?][]
  counts?: () => Map<string, MailCount>
  label?: string
}) {
  const [open, toggle] = useState(false)
  const totals = open ? counts?.() : undefined
  return (
    <div
      className="menu"
      onKeyDown={(e) => {
        if (e.key === 'Escape') toggle(false)
      }}
    >
      <button
        title={label}
        aria-label={label}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {title}
      </button>
      {open && (
        <>
          <div className="curtain" onClick={() => toggle(false)} />
          <div className="options">
            {items.map(([t, click, selected]) => (
              <button
                key={t}
                aria-description={
                  totals?.has(t) ? countDescription(totals.get(t)) : undefined
                }
                onClick={() => {
                  toggle(false)
                  click()
                }}
              >
                <span>{t}</span>
                {totals?.has(t) && <MailCounter count={totals.get(t)} />}
                {selected && <Check />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
export type Actions = {
  select: (id: number) => void
  plan: (date?: string, id?: string, artist?: number) => void
  profile: (id: number) => void
  compose: (mode: string, id: number) => void
  toast: (msg: string) => void
}

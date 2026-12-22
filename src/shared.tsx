import { useState, type ReactNode } from 'react'
import { Star, ChevronDown, Check } from 'lucide-react'
import { colors, states, useDB, type Band } from './data'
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
  return (
    <label className="status">
      <Tag value={b.status} />
      <ChevronDown />
      <select
        value={b.status}
        aria-label="Booking-Status"
        onChange={(e) => {
          const status = Number(e.target.value)
          if (
            status === 6 &&
            !window.confirm(
              'Booking als zugesagt markieren? Die Kalendertermine bleiben unverändert.',
            )
          )
            return
          patch(b.id, { status }, states[b.status] + ' → ' + states[status])
        }}
      >
        {states.map((s, i) => (
          <option value={i} key={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Menu({
  title,
  items,
  label,
}: {
  title: ReactNode
  items: [string, () => void, boolean?][]
  label?: string
}) {
  const [open, toggle] = useState(false)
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
                onClick={() => {
                  toggle(false)
                  click()
                }}
              >
                {t}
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

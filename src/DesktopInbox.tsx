import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import type { Thread } from './Correspondence'

type InboxUpdate = {
  count: number
  tray: boolean
  sender: string
  subject: string
}
declare global {
  interface Window {
    __BUCKO_INBOX__?: (update: InboxUpdate) => Promise<void>
  }
}
const desktop = window.__BUCKO_INBOX__
const preferences = create(() => ({
  alerts: localStorage.getItem('bucko.desktop.alerts') === 'true',
  tray: localStorage.getItem('bucko.desktop.tray') === 'true',
  failed: false,
}))
function send(update: InboxUpdate) {
  desktop?.(update).then(
    () => preferences.setState({ failed: false }),
    () => preferences.setState({ failed: true }),
  )
}
export function clearDesktopInbox() {
  send({ count: 0, tray: false, sender: '', subject: '' })
}

export function useDesktopInbox(
  count: number,
  primaryIds: Set<number>,
  threads: Thread[],
  loaded?: boolean,
) {
  const { tray, alerts } = preferences()
  const previous = useRef<{
    max: number
    count: number
    tray: boolean
    alerts: boolean
  } | null>(null)
  const since = useRef(Date.now() - 5 * 60_000)
  useEffect(() => {
    if (!desktop || !loaded) return
    const before = previous.current
    let max = before?.max ?? 0
    let sender = '',
      subject = '',
      added = 0,
      latest = 0
    for (const thread of threads) {
      for (const m of thread.messages) {
        if (!m.inbound || m.sent) continue
        max = Math.max(max, m.inbound)
        // A read/unread change, a restored message or an initial import is not a new arrival.
        if (
          !alerts ||
          !before?.alerts ||
          m.inbound <= before.max ||
          !primaryIds.has(m.inbound) ||
          !(Date.parse(m.stamp) >= since.current)
        )
          continue
        added++
        if (m.inbound > latest) {
          latest = m.inbound
          sender = m.sender || m.email || 'Neue Nachricht'
          subject = m.subject || 'Ohne Betreff'
        }
      }
    }
    previous.current = { max, count, tray, alerts }
    if (added > 1) {
      subject = sender + ' · ' + subject
      sender = added + ' neue E-Mails'
    }
    if (added || before?.count !== count || before.tray !== tray)
      send({ count, tray, sender, subject })
  }, [count, primaryIds, threads, loaded, tray, alerts])
}

export function DesktopSettings() {
  const settings = preferences()
  if (!desktop) return null
  function toggle(key: 'alerts' | 'tray', label: string) {
    return (
      <label className="flex">
        <input
          type="checkbox"
          checked={settings[key]}
          onChange={(e) => {
            const enabled = e.target.checked
            localStorage.setItem('bucko.desktop.' + key, String(enabled))
            preferences.setState({ [key]: enabled })
          }}
        />
        {label}
      </label>
    )
  }
  return (
    <section className="desktopPrefs">
      <h3>Windows-App</h3>
      <p>
        Die Taskleiste zeigt die Anzahl ungelesener Konversationen im
        Posteingang.
      </p>
      {toggle('alerts', 'Neue Mails mit Absender und Betreff anzeigen')}
      {toggle('tray', 'Beim Schließen im Infobereich weiterlaufen')}
      <p>
        Gilt sofort auf diesem Gerät. Über das Bucko-Symbol im Infobereich
        kannst du die App wieder öffnen oder beenden.
      </p>
      {settings.failed && (
        <p role="alert">
          Windows konnte den Posteingang nicht anzeigen. Bitte die App neu
          starten.
        </p>
      )}
    </section>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { Mail, Minus, Maximize2, Minimize2, X } from 'lucide-react'
import { useDB, type Draft } from './data'
import { withSignature } from './DesignInsert'
import { Composer } from './Composer'
import { sendDraft, DeliveryNotice } from './MailDecision'
import './draftDock.css'

export function useDraftDock() {
  const [windows, set] = useState<Draft[]>([])
  const [active, focus] = useState<string>()
  function start(d: Draft) {
    const existing = windows.find(
      (w) =>
        w.id === d.id ||
        (d.replyTo &&
          d.replyTo === w.replyTo &&
          d.replySentId === w.replySentId &&
          w.to === d.to &&
          !d.sent &&
          !w.sent &&
          !useDB.getState().drafts.some((x) => x.id === d.id)),
    )
    if (!existing) {
      const initial = withSignature(d)
      set((prev) => [...prev, initial])
    }
    focus(existing?.id ?? d.id)
  }
  function close(id: string) {
    set((prev) => prev.filter((w) => w.id !== id))
    focus((current) => (current === id ? undefined : current))
  }
  // Discarding a minimized draft in the folder must also remove its tab.
  useEffect(
    () =>
      useDB.subscribe((state, before) => {
        if (before.drafts === state.drafts) return
        const remaining = new Set(state.drafts.map((d) => d.id))
        for (const old of before.drafts)
          if (old.id !== active && !remaining.has(old.id)) close(old.id)
      }),
    [active],
  )
  return {
    windows,
    active,
    focus,
    start,
    close,
    reset() {
      set([])
      focus(undefined)
    },
  }
}

type Dock = ReturnType<typeof useDraftDock>
function title(d: Draft) {
  return d.sent
    ? 'Gesendete Nachricht'
    : d.replySentId
      ? 'Weiterschreiben'
      : d.replyTo || /^Re:/i.test(d.subject)
        ? 'Antworten'
        : 'Neue Nachricht'
}

export function DraftDock({
  dock,
  toast,
}: {
  dock: Dock
  toast: (msg: string) => void
}) {
  const { windows, active, focus, close } = dock
  const drafts = useDB((s) => s.drafts)
  const [large, resize] = useState(false)
  const inside = useRef<PointerEvent | null>(null)
  // The contact picker, source viewer and confirmation dialogs render in
  // portals. React capture sees them even though DOM containment would not.
  useEffect(() => {
    if (!active) return
    function outside(e: PointerEvent) {
      if (inside.current !== e) focus(undefined)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [active, focus])
  const [uploads, setUploads] = useState<string[]>([])
  const imageBusy = useCallback((id: string, uploading: boolean) => {
    setUploads((ids) =>
      ids.includes(id) === uploading
        ? ids
        : uploading
          ? [...ids, id]
          : ids.filter((x) => x !== id),
    )
  }, [])
  const [pending, setPending] = useState<string[]>([])
  const [notices, setNotices] = useState<{ message: string; draft?: Draft }[]>(
    [],
  )
  async function send(draft: Draft, form: HTMLFormElement) {
    const id = draft.id
    if (pending.includes(id)) return
    setPending((list) => [...list, id])
    try {
      const result = await sendDraft(draft)
      if ('error' in result) {
        setNotices((list) => [...list, { message: result.error, draft }])
        return
      }
      const panel = form.closest<HTMLElement>('.draftWindow')
      if (
        panel &&
        !panel.hidden &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        const exit = panel.animate(
          [
            { transform: 'translateX(0)', opacity: 1 },
            { transform: 'translateX(calc(100% + 28px))', opacity: 0 },
          ],
          {
            duration: 235,
            easing: 'cubic-bezier(.45,0,.8,.55)',
            fill: 'forwards',
          },
        )
        await exit.finished.catch(() => {})
      }
      close(id)
      if (result.warning)
        setNotices((list) => [...list, { message: result.warning! }])
      else toast(result.success)
    } finally {
      setPending((list) => list.filter((key) => key !== id))
    }
  }
  const notice = notices[0]
  if (!windows.length && !notice) return null
  return (
    <div
      className={'draftDock' + (large ? ' enlarged' : '')}
      onPointerDownCapture={(e) => {
        inside.current = e.nativeEvent
      }}
    >
      {notice && (
        <DeliveryNotice
          message={notice.message}
          accepted={!notice.draft}
          close={() => {
            if (notice.draft) dock.start(notice.draft)
            setNotices((list) => list.slice(1))
          }}
        />
      )}
      {windows.map((d) => (
        <div
          key={d.id}
          role="dialog"
          aria-label={title(d)}
          aria-busy={pending.includes(d.id) || uploads.includes(d.id)}
          className="draftWindow"
          hidden={active !== d.id}
          onKeyDown={(e) => {
            if (
              e.key === 'Escape' &&
              !e.defaultPrevented &&
              e.currentTarget.contains(e.target as Node)
            ) {
              e.stopPropagation()
              focus(undefined)
            }
          }}
        >
          <div className="draftTitle flex">
            <button
              type="button"
              className="flex"
              aria-label="Nachricht einklappen"
              title="Minimieren"
              onClick={() => focus(undefined)}
            >
              <Mail />
              <h2>{title(d)}</h2>
            </button>
            <button
              type="button"
              aria-label="Minimieren"
              title="Minimieren"
              onClick={() => focus(undefined)}
            >
              <Minus />
            </button>
            <button
              type="button"
              className="resizeDraft"
              aria-label={large ? 'Verkleinern' : 'Vergrößern'}
              title={large ? 'Verkleinern' : 'Vergrößern'}
              onClick={() => resize(!large)}
            >
              {large ? <Minimize2 /> : <Maximize2 />}
            </button>
            <button
              type="button"
              className="icon windowClose"
              title="Schließen"
              aria-label="Schließen"
              disabled={pending.includes(d.id) || uploads.includes(d.id)}
              onClick={() => close(d.id)}
            >
              <X />
            </button>
          </div>
          <Composer
            imageBusy={imageBusy}
            draft={d}
            busy={pending.includes(d.id)}
            send={send}
            active={active === d.id}
            close={() => close(d.id)}
            toast={toast}
          />
        </div>
      ))}
      <div className="draftTabs" aria-label="Minimierte Nachrichten">
        {windows
          .filter((w) => w.id !== active)
          .map((w) => {
            const draft = drafts.find((d) => d.id === w.id) ?? w
            const label = draft.subject.trim() || draft.to || title(w)
            return (
              <div className="draftTab" key={w.id}>
                <button
                  type="button"
                  className="flex"
                  title={label}
                  aria-label={'Öffnen · ' + label}
                  onClick={() => focus(w.id)}
                >
                  <Mail />
                  <span>{label}</span>
                </button>
                <button
                  type="button"
                  className="icon windowClose"
                  aria-label={'Tab schließen · ' + label}
                  title="Tab schließen"
                  disabled={pending.includes(w.id) || uploads.includes(w.id)}
                  onClick={() => close(w.id)}
                >
                  <X />
                </button>
              </div>
            )
          })}
      </div>
    </div>
  )
}

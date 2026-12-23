import type { CSSProperties, ReactNode } from 'react'
import { Check, Download, CircleAlert } from 'lucide-react'
import { create } from 'zustand'
import './attachmentDownload.css'

type Transfer = { phase: 'loading' | 'done' | 'error'; percent: number }
// Track files independently so changing slides or closing the viewer does
// not interrupt a download or show its success on the next attachment.
const useTransfers = create<Record<string, Transfer | undefined>>(() => ({}))
function start(href: string, name: string, size: number) {
  const current = useTransfers.getState()[href]
  if (current && current.phase !== 'error') return
  const update = (value: Transfer) => useTransfers.setState({ [href]: value })
  const finish = (phase: 'done' | 'error') => {
    const result = { phase, percent: phase === 'done' ? 100 : 0 }
    update(result)
    window.setTimeout(
      () => {
        if (useTransfers.getState()[href] !== result) return
        const next = { ...useTransfers.getState() }
        delete next[href]
        useTransfers.setState(next, true)
      },
      phase === 'done' ? 1500 : 4500,
    )
  }
  update({ phase: 'loading', percent: 0 })
  const req = new XMLHttpRequest()
  req.open('GET', href)
  req.responseType = 'blob'
  req.onprogress = ({ loaded }) => {
    if (size > 0)
      update({
        phase: 'loading',
        percent: Math.min(99, Math.floor((100 * loaded) / size)),
      })
  }
  req.onloadend = () => {
    const blob = req.response
    if (
      req.status !== 200 ||
      !(blob instanceof Blob) ||
      blob.size !== size ||
      !req.getResponseHeader('Content-Disposition')?.startsWith('attachment')
    ) {
      finish('error')
      return
    }
    // Use the bytes already received, avoiding a second request to Bucko.
    const save = document.createElement('a')
    try {
      const url = URL.createObjectURL(blob)
      window.setTimeout(() => URL.revokeObjectURL(url), 60000)
      save.href = url
      save.download = name
      save.hidden = true
      document.body.append(save)
      save.click()
      finish('done')
    } catch {
      finish('error')
    } finally {
      save.remove()
    }
  }
  req.send()
}
export function AttachmentDownload({
  href,
  file,
  children,
}: {
  href: string
  file: { name: string; size: number }
  children?: ReactNode
}) {
  const transfer = useTransfers((s) => s[href])
  const phase = transfer?.phase
  const busy = phase === 'loading'
  const label = children ? file.name : 'Bild herunterladen'
  const status = busy
    ? 'Download läuft'
    : phase === 'done'
      ? 'Datei empfangen'
      : phase === 'error'
        ? 'Download fehlgeschlagen · Erneut versuchen'
        : ''
  return (
    <a
      className={children ? 'attachmentDownload' : 'icon attachmentDownload'}
      href={href}
      download={file.name}
      aria-label={children ? undefined : label}
      aria-busy={busy}
      aria-disabled={busy || phase === 'done'}
      title={
        busy && transfer
          ? status + ' · ' + transfer.percent + ' %'
          : status || label
      }
      data-phase={phase}
      onClick={(e) => {
        e.preventDefault()
        start(href, file.name, file.size)
      }}
    >
      {children}
      <i
        key={href}
        className="downloadGlyph"
        aria-hidden="true"
        style={
          {
            '--download-cut': 100 - (transfer?.percent ?? 0) + '%',
          } as CSSProperties
        }
      >
        {phase === 'error' ? <CircleAlert /> : <Download />}
        <i className="downloadFill">
          <Download />
          <Check />
        </i>
      </i>
      <small className="downloadStatus" role="status">
        {status}
      </small>
    </a>
  )
}

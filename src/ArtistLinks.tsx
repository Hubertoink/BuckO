import { useState, useRef } from 'react'
import { Popover } from '@mui/material'
import { Globe, Pencil, Plus, Trash2 } from 'lucide-react'
import { useDB, type Band } from './data'
import {
  artistLinkKey,
  profileTarget,
  BandVideos,
  excludedLinks,
  bandLinks,
  site,
  SmartLink,
  useLetters,
  videoLink,
} from './Correspondence'
import { WindowClose } from './shared'
import type { Application } from './Press'
import type { Material } from './materialFiles'

function parseLink(value: string) {
  const raw = value.trim()
  if (!raw || /[\s\\]/.test(raw)) return
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw)
    const service = site(url.href)
    if (
      !service ||
      !/^[\w.-]+\.[a-z\d-]{2,}$/i.test(url.hostname) ||
      url.hostname.includes('..')
    )
      return
    if (service.brand) {
      for (const key of [...url.searchParams.keys()])
        if (/^utm_|^si$|^fbclid$|^igsh/i.test(key)) url.searchParams.delete(key)
    }
    return {
      url: url.href,
      name: service.brand?.[1] || service.host,
      logo: service.brand?.[2] || Globe,
      color: service.brand?.[3],
    }
  } catch {
    return
  }
}

function LinkEditor({
  b,
  known,
}: {
  b: Band
  known: Map<string, { url: string; text: string }>
}) {
  const patch = useDB((s) => s.patch)
  const [anchor, set] = useState<HTMLElement | null>(null)
  const [raw, change] = useState('')
  const [editing, select] = useState<string>()
  const [removing, remove] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  const manual = b.profileLinks ?? []
  const parsed = parseLink(raw)
  const duplicate = parsed && known.get(artistLinkKey(parsed.url))
  const exists = duplicate && duplicate.url !== editing
  function reset() {
    change('')
    select(undefined)
    remove(undefined)
  }
  function close() {
    set(null)
    reset()
  }
  return (
    <>
      <button
        className="addProfileLink flex"
        type="button"
        onClick={(e) => set(e.currentTarget)}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        aria-label="Link hinzufügen"
        title="Link hinzufügen oder bearbeiten"
      >
        <Plus />
        Link
      </button>
      <Popover
        open={!!anchor}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{
          paper: {
            className: 'profilePop profileLinkEditor',
            role: 'dialog',
            'aria-label': 'Bandlinks',
          },
        }}
      >
        <WindowClose run={close} label="Bandlinks schließen" />
        <h3>{editing ? 'Link bearbeiten' : 'Link hinzufügen'}</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!parsed || exists) return
            const profileLinks = editing
              ? manual.map((url) => (url === editing ? parsed.url : url))
              : [...manual, parsed.url]
            patch(
              b.id,
              { profileLinks },
              parsed.name +
                (editing ? ' · Link bearbeitet' : ' · Link hinzugefügt'),
            )
            close()
          }}
        >
          <input
            ref={input}
            autoFocus
            aria-label="Link zur Band"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={2048}
            value={raw}
            onChange={(e) => {
              change(e.target.value)
              remove(undefined)
            }}
            placeholder="instagram.com/bandname"
          />
          <div className="flex between">
            <div className="linkPreview" role="status">
              {exists ? (
                'Link bereits vorhanden'
              ) : parsed ? (
                <span className="flex">
                  <parsed.logo style={{ color: parsed.color }} />
                  {parsed.name}
                </span>
              ) : raw.trim() ? (
                'Bitte eine gültige Webadresse eingeben.'
              ) : (
                'Plattform wird automatisch erkannt.'
              )}
            </div>
            <button
              className="btn primary"
              disabled={!parsed || !!exists || parsed.url === editing}
            >
              {editing ? 'Speichern' : 'Hinzufügen'}
            </button>
          </div>
        </form>
        {manual.length > 0 && (
          <div className="manualLinks">
            <strong>Eigene Links</strong>
            {manual.map((url) => {
              const name = parseLink(url)?.name || 'Link'
              return (
                <div key={url} className="flex">
                  <div className="grow">
                    <SmartLink item={{ url, text: name }} />
                    <small title={url}>{url}</small>
                  </div>
                  {removing === url ? (
                    <>
                      <button onClick={() => remove(undefined)}>
                        Abbrechen
                      </button>
                      <button
                        className="confirmRemove"
                        onClick={() => {
                          patch(
                            b.id,
                            { profileLinks: manual.filter((x) => x !== url) },
                            name + ' · Link entfernt',
                          )
                          if (editing === url) reset()
                          remove(undefined)
                        }}
                      >
                        Entfernen
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        title="Bearbeiten"
                        aria-label={name + ' bearbeiten'}
                        onClick={() => {
                          select(url)
                          change(url)
                          remove(undefined)
                          input.current?.focus()
                        }}
                      >
                        <Pencil />
                      </button>
                      <button
                        title="Entfernen"
                        aria-label={name + ' entfernen'}
                        onClick={() => remove(url)}
                      >
                        <Trash2 />
                      </button>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Popover>
    </>
  )
}
export function useProfileLinks({
  b,
  applications,
  items,
}: {
  b: Band
  applications: Application[]
  items: Material[]
}) {
  const artists = useDB((s) => s.artists)
  const cat = useLetters()
  const blocked = new Set(
    b.researchDecisions
      ?.filter(
        (d) =>
          !d.accepted && d.source.startsWith('web:') && site(d.source.slice(4)),
      )
      .map((d) => artistLinkKey(d.source.slice(4))),
  )
  const kitHosts = new Set(
    applications.flatMap((a) =>
      a.material.filter((m) => m.label === 'EPK').map((m) => site(m.url)?.host),
    ),
  )
  const links = new Map<string, { url: string; text: string }>()
  const findings = (cat.artistChecks?.[b.group] || []).flatMap((f) => f.links)
  const uncertain = excludedLinks(cat.artistChecks?.[b.group])
  for (const d of b.researchDecisions || [])
    if (d.accepted)
      for (const url of d.links)
        if (site(url)) uncertain.delete(artistLinkKey(url))
  function add(url?: string, label?: string) {
    const service = site(url)
    if (!service || !url) return
    // Bare EPK aliases on the same host belong with the mail evidence.
    // Keep distinct music links and explicitly supplied artist websites.
    if (
      !label &&
      !findings.some((f) => f.kit && f.url === url) &&
      kitHosts.has(service.host) &&
      /(?:^|[-_/.])(epk|press[-_]?kit|pressemappe)(?:$|[-_/.])/i.test(
        new URL(url).pathname,
      )
    )
      return
    const key = artistLinkKey(url)
    if (uncertain.has(key) && label !== 'manual' && label !== 'Website') return
    if (blocked.has(key) && label !== 'manual') return
    if (
      label !== 'manual' &&
      findings.some((f) => f.kit && f.page && f.url === url) &&
      /\.(?:png|jpe?g|gif|webp|pdf|txt)$/i.test(url)
    )
      return
    url = profileTarget(url)
    const displayKey = artistLinkKey(url)
    if (
      (blocked.has(displayKey) && label !== 'manual') ||
      links.has(displayKey)
    )
      return
    const text =
      label === 'EPK' || findings.some((f) => f.kit && f.url === url)
        ? 'Pressekit'
        : service.brand?.[1] || service.host
    links.set(displayKey, { url, text })
  }
  for (const url of b.profileLinks ?? []) add(url, 'manual')
  for (const a of applications)
    for (const link of a.material) add(link.url, link.label)
  add(b.website, 'Website')
  for (const item of bandLinks(b, artists, cat).links.values()) add(item.url)
  for (const f of items) for (const url of f.links || []) add(url)
  const compact = (s: string) =>
    s
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
  const name = compact(b.name)
  const candidates = [...links.values()].filter((l) => {
    const service = site(l.url)
    if (!service || service.brand || l.text === 'Pressekit') return false
    const u = new URL(l.url)
    if (
      u.search ||
      u.hash ||
      /\.(?:png|jpe?g|gif|webp|pdf|zip)$/i.test(u.pathname)
    )
      return false
    return (
      (b.website &&
        site(b.website) &&
        artistLinkKey(l.url) === artistLinkKey(b.website)) ||
      (u.pathname === '/' &&
        (b.profileLinks?.includes(l.url) ||
          (name.length >= 3 &&
            compact(service.host.split('.')[0]).includes(name)) ||
          (service.host === b.email?.toLowerCase().split('@')[1] &&
            findings.some((f) => f.confirmed && f.url === l.url))))
    )
  })
  const website =
    candidates.find(
      (l) =>
        b.website &&
        site(b.website) &&
        artistLinkKey(l.url) === artistLinkKey(b.website),
    ) || candidates[0]
  return { links, findings, website }
}
export function ProfileLinks({
  b,
  data,
}: {
  b: Band
  data: ReturnType<typeof useProfileLinks>
}) {
  const { links, findings, website } = data
  const list = [...links.values()].filter(
    (l) => l !== website && !videoLink(l.url),
  )
  const videos = [...links.values()].map((l) => l.url).filter(videoLink)
  return (
    <>
      <div className="bandLinks">
        {list.map(({ url, text }) => {
          const same = list.filter((x) => x.text === text)
          const suffix = new URL(url).pathname.split('/').filter(Boolean).pop()
          const label =
            same.length > 1
              ? text +
                ' · ' +
                (suffix &&
                !url.includes('#') &&
                suffix.length < 28 &&
                same.filter((x) =>
                  new URL(x.url).pathname.endsWith('/' + suffix),
                ).length === 1
                  ? suffix
                  : same.findIndex((x) => x.url === url) + 1)
              : text
          return <SmartLink key={url} item={{ url, text: label }} />
        })}
        <LinkEditor b={b} known={links} />
      </div>
      <BandVideos key={b.group} urls={videos} findings={findings} />
    </>
  )
}

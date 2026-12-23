import { useState, useRef } from 'react'
import {
  GripVertical,
  Waves,
  Blend,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  Check,
  Copy,
  FileText,
  Image,
  Link2,
  MailPlus,
  Minus,
  Monitor,
  Moon,
  PenLine,
  Plus,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Type,
  UserRound,
  X,
  GalleryHorizontalEnd,
} from 'lucide-react'
import { useDB } from './data'
import { api, useServer } from './Workspace'
import { live } from './mode'
import { ask, useAI } from './assistant'
import { safeHtml, storeImage } from './draftImages'
import { Icon } from './shared'
import {
  type Block,
  type Design,
  type Kind,
  type Library,
  block,
  blocks,
  colors,
  channels,
  platforms,
  createDesign,
  defaults,
  libraryId,
  tokens,
  unresolved,
  urlOf,
} from './mailDesign'
import {
  designedBody,
  designDraft,
  useAudience,
  type Compose,
} from './DesignTools'
import { EffectStudio } from './EffectStudio'
import type { EffectKind } from './effects/render'
import { useBlockDrag } from './useBlockDrag'
import { DesignText, type TextTarget } from './DesignText'
import './mailDesign.css'

const glyph = {
  text: Type,
  heading: Type,
  banner: GalleryHorizontalEnd,
  photo: Image,
  flux: Waves,
  grain: Blend,
  logo: Image,
  button: ArrowUpRight,
  event: CalendarDays,
  line: Minus,
  social: Link2,
  marketing: Link2,
  contact: UserRound,
}
const labels: Record<string, string> = {
  event: 'Datum, Uhrzeit und bestätigte Bands des Abends.',
  marketing:
    'Zeigt die hinterlegten Links zum Auftritt. Ohne Links bleibt dieser Block unsichtbar.',
  contact: 'Bandname, E-Mail und Website aus dem Profil.',
  line: 'Verwendet die Akzentfarbe des Designs.',
}
function LibraryEditor({
  doc,
  patch,
  toast,
}: {
  doc: Design
  patch: (p: Partial<Design>) => void
  toast: (s: string) => void
}) {
  const [studio, openStudio] = useState<{ kind: EffectKind; index: number }>()
  const [active, setActive] = useState(0)
  const [add, showAdd] = useState(false)
  const [loading, busy] = useState(false)
  const target = useRef<
    HTMLInputElement | HTMLTextAreaElement | TextTarget | null
  >(null)
  const parts = doc.blocks
  const current = parts[active]
  const update = (p: Partial<Block>) =>
    patch({ blocks: parts.map((b, i) => (i === active ? { ...b, ...p } : b)) })
  function move(from: number, to: number) {
    const next = [...parts]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    patch({ blocks: next })
    setActive(current ? next.indexOf(current) : -1)
  }
  const drag = useBlockDrag(parts, move)
  function removeBlock() {
    patch({ blocks: parts.filter((_, i) => i !== active) })
    setActive(Math.min(active, parts.length - 2))
  }
  function insert(t: string) {
    const el = target.current
    if (el && 'element' in el) {
      if (el.element.isConnected) el.insert('[' + t + ']')
      else toast('Erst ein Textfeld auswählen')
      return
    }
    if (!el?.isConnected) {
      toast('Erst ein Textfeld auswählen')
      return
    }
    el.focus()
    el.setRangeText(
      '[' + t + ']',
      el.selectionStart ?? 0,
      el.selectionEnd ?? 0,
      'end',
    )
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  async function upload(file: File) {
    if (
      !['image/png', 'image/jpeg'].includes(file.type) ||
      file.size > (live ? 6 : 1) * 1024 * 1024
    ) {
      toast('Bitte ein kleineres PNG oder JPEG auswählen.')
      return
    }
    busy(true)
    try {
      const url = await storeImage(file, libraryId)
      const latest = useDB.getState().mailDesign ?? defaults
      const saved = latest.items.find((t) => t.id === doc.id)
      if (saved && saved.blocks.includes(current)) {
        const items = latest.items.map((t) =>
          t === saved
            ? {
                ...t,
                blocks: t.blocks.map((b) =>
                  b === current ? { ...b, url, bytes: file.size } : b,
                ),
              }
            : t,
        )
        useDB.setState({ mailDesign: { ...latest, items } })
      }
    } catch {
      toast('Bild konnte nicht gespeichert werden.')
    } finally {
      busy(false)
    }
  }
  return (
    <div className="mdEditor">
      {studio && (
        <EffectStudio
          kind={studio.kind}
          initial={parts[studio.index]?.effect}
          close={() => openStudio(undefined)}
          apply={(b) => {
            const next = [...parts]
            next[studio.index] = b
            patch({ blocks: next })
            setActive(studio.index)
            openStudio(undefined)
            requestAnimationFrame(() =>
              document
                .querySelector('.mdPart.editing')
                ?.scrollIntoView({ block: 'nearest' }),
            )
          }}
        />
      )}
      <label>
        Name
        <input
          value={doc.name}
          maxLength={70}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </label>
      {!doc.signature && (
        <label>
          Betreff
          <input
            maxLength={300}
            value={doc.subject}
            onFocus={(e) => (target.current = e.currentTarget)}
            onChange={(e) => patch({ subject: e.target.value })}
          />
        </label>
      )}
      <div className="mdStyle flex">
        <div role="group" aria-label="Akzentfarbe" className="flex">
          {Object.entries(colors).map(([name, value]) => (
            <button
              key={name}
              title={name}
              aria-label={name}
              aria-pressed={name === doc.tone}
              style={{ background: value }}
              onClick={() => patch({ tone: name as Design['tone'] })}
            >
              {name === doc.tone && <Check />}
            </button>
          ))}
        </div>
        <select
          aria-label="Schriftgröße"
          value={doc.size}
          onChange={(e) => patch({ size: e.target.value as Design['size'] })}
        >
          <option value="small">Klein · 13 px</option>
          <option value="normal">Normal · 15 px</option>
          <option value="large">Groß · 18 px</option>
        </select>
      </div>
      <div className="mdBlockHead flex">
        <b className="grow">Bausteine</b>
        <button
          className="flex"
          aria-expanded={add}
          onClick={() => showAdd(!add)}
        >
          {add ? <X /> : <Plus />} Baustein
        </button>
      </div>
      {add && (
        <div className="mdChoices">
          {(Object.keys(blocks) as Kind[]).map((k) => {
            const Glyph = glyph[k]
            return (
              <button
                className="flex"
                key={k}
                onClick={() => {
                  if (k === 'flux' || k === 'grain') {
                    showAdd(false)
                    openStudio({ kind: k, index: parts.length })
                    return
                  }
                  patch({ blocks: [...parts, block(k)] })
                  setActive(parts.length)
                  showAdd(false)
                  requestAnimationFrame(() =>
                    document
                      .querySelector('.mdPart.editing')
                      ?.scrollIntoView({ block: 'nearest' }),
                  )
                }}
              >
                <Glyph />
                {blocks[k]}
              </button>
            )
          })}
        </div>
      )}
      {parts.map((b, i) => {
        const Glyph = glyph[b.kind]
        const selected = active === i
        return (
          <div key={i} className={'mdPart' + (selected ? ' editing' : '')}>
            <div className="flex">
              <button
                className="mdSelect flex grow"
                aria-expanded={selected}
                onPointerDown={
                  parts.length > 1 ? (e) => drag.start(e, i) : undefined
                }
                onClick={(e) => {
                  if (e.detail && drag.suppressClick.current) return
                  setActive(selected ? -1 : i)
                }}
              >
                {parts.length > 1 && (
                  <span
                    className="mdGrip"
                    aria-hidden="true"
                    title="Zum Verschieben ziehen"
                  >
                    <GripVertical />
                  </span>
                )}
                <Glyph />
                {blocks[b.kind]}
                {!selected && <span>{b.text}</span>}
              </button>
              {selected && (
                <>
                  {i > 0 && (
                    <Icon label="Nach oben" run={() => move(i, i - 1)}>
                      <ArrowUp />
                    </Icon>
                  )}
                  {i < parts.length - 1 && (
                    <Icon label="Nach unten" run={() => move(i, i + 1)}>
                      <ArrowDown />
                    </Icon>
                  )}
                  <Icon label="Baustein entfernen" run={removeBlock}>
                    <Trash2 />
                  </Icon>
                </>
              )}
            </div>
            {selected && (
              <div className="mdEditPart">
                {b.effect && (
                  <button
                    className="btn"
                    onClick={() =>
                      openStudio({ kind: b.kind as EffectKind, index: i })
                    }
                  >
                    <PenLine />
                    Motiv bearbeiten · {b.effect.animated ? 'GIF' : 'PNG'}
                  </button>
                )}
                {labels[b.kind] && <small>{labels[b.kind]}</small>}
                {b.kind === 'text' && (
                  <DesignText
                    block={b}
                    update={update}
                    focus={(el) => (target.current = el)}
                  />
                )}
                {['heading', 'banner', 'button'].includes(b.kind) && (
                  <textarea
                    rows={2}
                    aria-label="Text des Bausteins"
                    placeholder="Text schreiben …"
                    value={b.text ?? ''}
                    onFocus={(e) => (target.current = e.currentTarget)}
                    onChange={(e) => update({ text: e.target.value })}
                  />
                )}
                {['photo', 'logo'].includes(b.kind) && (
                  <label className="mdImage flex">
                    <Image />
                    {loading
                      ? 'Wird gespeichert …'
                      : b.url
                        ? 'Bild ersetzen'
                        : 'PNG oder JPEG wählen'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      disabled={loading}
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void upload(f)
                        e.target.value = ''
                      }}
                    />
                  </label>
                )}
                {(b.kind === 'button' ||
                  b.kind === 'social' ||
                  b.kind === 'marketing') &&
                  channels.slice(0, b.kind === 'button' ? 1 : 3).map((k) => (
                    <div className="mdLink" key={k}>
                      {b.kind !== 'marketing' && (
                        <label>
                          {b.kind === 'button' ? 'Zieladresse' : platforms[k]}
                          <input
                            type="url"
                            aria-invalid={
                              !!b[k] && !urlOf(b[k]) && !b[k]?.startsWith('[')
                            }
                            placeholder="https://…"
                            value={b[k] ?? ''}
                            onFocus={(e) => (target.current = e.currentTarget)}
                            onChange={(e) => update({ [k]: e.target.value })}
                          />
                        </label>
                      )}
                      {b.kind !== 'button' && (
                        <label>
                          {b.kind === 'marketing'
                            ? platforms[k] + ' · Anzeigename'
                            : 'Anzeigename'}
                          <input
                            type="text"
                            aria-label={platforms[k] + ' · Anzeigename'}
                            maxLength={100}
                            placeholder={platforms[k]}
                            value={b.linkNames?.[k] ?? ''}
                            onFocus={(e) => (target.current = e.currentTarget)}
                            onChange={(e) =>
                              update({
                                linkNames: {
                                  ...b.linkNames,
                                  [k]: e.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        )
      })}
      {(!doc.signature || current) && (
        <details className="mdTokens">
          <summary>Platzhalter einfügen</summary>
          {tokens.map((t) => (
            <button
              key={t}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(t)}
            >
              {t}
            </button>
          ))}
        </details>
      )}
    </div>
  )
}

export function MailDesigner({
  compose,
  toast,
}: {
  compose: Compose
  toast: (s: string) => void
}) {
  const lib = useDB((s) => s.mailDesign ?? defaults)
  const saving = useServer((s) => s.saving)
  const error = useServer((s) => s.error)
  const { online, demo } = useAI()
  const [signature, tab] = useState(false)
  const [id, select] = useState('')
  const [confirm, askDelete] = useState(false)
  const [mobile, resize] = useState(false)
  const [dark, toggle] = useState(false)
  const [prompt, write] = useState('')
  const [waiting, wait] = useState(false)
  const [proposal, setProposal] = useState<{
    target: Design
    text: string
    context: string
  }>()
  const audience = useAudience()
  const matches = lib.items.filter((t) => t.signature === signature)
  const doc = matches.find((t) => t.id === id) ?? matches[0]
  const mode = signature ? 'Signatur' : 'Vorlage'
  const save = (value: Partial<Library>) =>
    useDB.setState({ mailDesign: { ...lib, ...value } })
  function choose(key: string) {
    select(key)
    askDelete(false)
    setProposal(undefined)
  }
  function create(copy?: Design) {
    const key = crypto.randomUUID()
    const d = copy
      ? { ...structuredClone(copy), id: key, name: copy.name + ' · Kopie' }
      : createDesign(signature, 'Neue ' + mode, key, block('text'))
    save({ items: [...lib.items, d] })
    choose(d.id)
  }
  const patch = (p: Partial<Design>) =>
    save({ items: lib.items.map((t) => (t === doc ? { ...t, ...p } : t)) })
  function remove() {
    save({
      items: lib.items.filter((t) => t !== doc),
      initial: lib.initial === doc.id ? undefined : lib.initial,
      reply: lib.reply === doc.id ? undefined : lib.reply,
    })
    choose('')
  }
  const scope = [audience.band?.id, audience.slot?.id].join('/')
  const suggested = proposal?.target === doc && proposal?.context === scope
  const output =
    proposal && suggested
      ? {
          ...doc,
          blocks: doc.blocks.some((b) => b.kind === 'text')
            ? doc.blocks.map((b, i) =>
                i === doc.blocks.findIndex((t) => t.kind === 'text')
                  ? block('text', proposal.text)
                  : b,
              )
            : [block('text', proposal.text), ...doc.blocks],
        }
      : doc
  const html = output
    ? safeHtml(designedBody(output, audience.ctx), libraryId)
    : ''
  const subject = output ? audience.ctx.fill(output.subject) : ''
  function preview(value: string) {
    const t = document.createElement('template')
    t.innerHTML = value
    const walker = document.createTreeWalker(t.content, NodeFilter.SHOW_TEXT)
    const nodes: Text[] = []
    while (walker.nextNode()) nodes.push(walker.currentNode as Text)
    for (const node of nodes) {
      if (!unresolved(node.data).length) continue
      node.replaceWith(
        ...node.data.split(/(\[[^\]\n]+\])/g).map((s) => {
          if (!unresolved(s).length) return s
          const mark = document.createElement('mark')
          mark.textContent = s
          return mark
        }),
      )
    }
    return t.innerHTML
  }
  const missing = unresolved(subject + ' ' + html.replace(/<[^>]*>/g, ''))
  async function generate() {
    const question = (
      'Schreibe einen E-Mail-Entwurf für ' +
      (audience.band?.name || 'die Band') +
      '. Ersetze den ersten Textblock dieser Vorlage. Nur den Nachrichtentext, ohne Signatur. Behalte offene Platzhalter der Vorlage in eckigen Klammern. ' +
      prompt +
      '\nTermin: ' +
      (audience.slot?.date || 'offen') +
      '\nVorlage: ' +
      doc.blocks
        .filter((b) => b.kind === 'text')
        .map((b) => audience.ctx.fill(b.text))
        .join(' ')
    ).slice(0, 1200)
    wait(true)
    try {
      const result = live
        ? await api('assistant/workspace', { question })
        : await ask(question, audience.band, [])
      if (!result.draft) throw Error()
      setProposal({ target: doc, text: result.text, context: scope })
    } catch {
      toast('Kein Textvorschlag verfügbar. Bitte erneut versuchen.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="view mailDesign enter">
      <div className="viewtitle flex">
        <h1>Mail-Design</h1>
        <span className="mdSaved flex grow">
          {error
            ? 'Synchronisierung prüfen'
            : saving
              ? 'Speichert …'
              : live
                ? 'Automatisch gespeichert'
                : 'Lokal gespeichert'}
        </span>
        {output && (
          <button
            className="btn primary"
            onClick={() => compose(designDraft(output, audience))}
          >
            <MailPlus /> Entwurf öffnen
          </button>
        )}
      </div>
      <div className="mdLayout">
        <aside className="mdLibrary">
          <div className="mdTabs flex">
            {['Vorlagen', 'Signaturen'].map((s, i) => (
              <button
                key={s}
                aria-pressed={signature === !!i}
                onClick={() => {
                  tab(!!i)
                  choose('')
                }}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="mdList">
            {matches.map((t) => (
              <button
                key={t.id}
                className="flex"
                aria-pressed={t === doc}
                onClick={() => choose(t.id)}
              >
                {signature ? <PenLine /> : <FileText />}
                <span>{t.name || 'Ohne Titel'}</span>
                {signature && [lib.initial, lib.reply].includes(t.id) && (
                  <Check />
                )}
              </button>
            ))}
          </div>
          <button className="btn" onClick={() => create()}>
            <Plus />
            {mode} anlegen
          </button>
          {signature && (
            <div className="mdDefaults">
              <b>Standard für</b>
              {(['initial', 'reply'] as const).map((k) => (
                <label key={k}>
                  {k === 'initial' ? 'Neue Nachrichten' : 'Antworten'}
                  <select
                    aria-label={
                      k === 'initial' ? 'Neue Nachrichten' : 'Antworten'
                    }
                    value={lib[k] ?? ''}
                    onChange={(e) => save({ [k]: e.target.value })}
                  >
                    <option value="">Ohne Signatur</option>
                    {matches.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </aside>
        {doc ? (
          <>
            <div className="mdEdit">
              <div className="mdTitle flex">
                <h2 className="grow">{mode} bearbeiten</h2>
                <Icon label={mode + ' duplizieren'} run={() => create(doc)}>
                  <Copy />
                </Icon>
                <Icon label={mode + ' löschen'} run={() => askDelete(!confirm)}>
                  <Trash2 />
                </Icon>
              </div>
              {confirm && (
                <div className="mdDelete flex">
                  <span className="grow">{mode} löschen?</span>
                  <button onClick={() => askDelete(false)}>Abbrechen</button>
                  <button onClick={remove}>Löschen</button>
                </div>
              )}
              <LibraryEditor
                key={doc.id}
                doc={doc}
                patch={patch}
                toast={toast}
              />
            </div>
            <div className="mdPreview">
              <div className="mdTitle flex">
                <h2 className="grow">Vorschau</h2>
                <Icon
                  label="Desktop"
                  active={!mobile}
                  run={() => resize(false)}
                >
                  <Monitor />
                </Icon>
                <Icon
                  label="Smartphone"
                  active={mobile}
                  run={() => resize(true)}
                >
                  <Smartphone />
                </Icon>
                <Icon
                  label={dark ? 'Helle Vorschau' : 'Dunkle Vorschau'}
                  run={() => toggle(!dark)}
                >
                  {dark ? <Sun /> : <Moon />}
                </Icon>
              </div>
              {audience.fields}
              <div
                className={
                  'mdPaper' + (mobile ? ' mdPhone' : '') + (dark ? ' dark' : '')
                }
              >
                {subject && <div className="mdSubject">{subject}</div>}
                <div dangerouslySetInnerHTML={{ __html: preview(html) }} />
              </div>
              {!!missing.length && (
                <p className="mdMissing">Noch offen · {missing.join(' · ')}</p>
              )}
              {!signature && (online || demo) && (
                <details className="mdAI">
                  <summary>
                    <Sparkles /> Text mit KI anpassen
                  </summary>
                  <textarea
                    placeholder="Was soll die KI ergänzen?"
                    maxLength={650}
                    value={prompt}
                    onChange={(e) => write(e.target.value)}
                  />
                  <small>
                    Der Vorschlag ersetzt den ersten Textblock nur in der
                    Vorschau und im Entwurf. Die Vorlage bleibt erhalten. Bei
                    der Anfrage gehen dein Hinweis, der Vorlagentext und die
                    ausgewählten Booking-Daten an OpenAI.
                  </small>
                  <div className="flex">
                    {suggested && (
                      <>
                        <button onClick={() => setProposal(undefined)}>
                          Zurücksetzen
                        </button>
                        <button className="btn" onClick={() => create(output)}>
                          Als Kopie speichern
                        </button>
                      </>
                    )}
                    <button
                      className="btn"
                      disabled={waiting || !prompt.trim()}
                      onClick={generate}
                    >
                      {waiting ? 'Formuliert …' : 'Vorschlag erstellen'}
                    </button>
                  </div>
                </details>
              )}
            </div>
          </>
        ) : (
          <div className="empty">Lege eine {mode} an.</div>
        )}
      </div>
    </div>
  )
}

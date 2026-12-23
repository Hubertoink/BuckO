import { useState, useRef, useEffect } from 'react'
import { Dialog } from '@mui/material'
import { Pause, Play, RotateCcw, Check, Blend, Waves } from 'lucide-react'
import { WindowClose, Icon } from './shared'
import { blocks, libraryId, type Block } from './mailDesign'
import { storeImage } from './draftImages'
import {
  createArt,
  encode,
  preset,
  duration,
  type EffectKind,
  type Effect,
} from './effects/render'
import { live } from './mode'

export function EffectStudio({
  kind,
  initial,
  close,
  apply,
}: {
  kind: EffectKind
  initial?: Effect
  close: () => void
  apply: (block: Block) => void
}) {
  const [s, set] = useState(() => initial ?? preset(kind))
  const [playing, play] = useState(
    () => !initial && !matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [progress, report] = useState<number>()
  const [error, warn] = useState('')
  const [unsupported, disable] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const seek = useRef<HTMLInputElement>(null)
  const phase = useRef(s.phase)
  const art = useRef<ReturnType<typeof createArt> | null>(null)
  const job = useRef<AbortController | null>(null)
  const busy = progress !== undefined
  const flux = kind === 'flux'
  const Glyph = flux ? Waves : Blend
  const change = (p: Partial<Effect>) => set((prev) => ({ ...prev, ...p }))
  function unavailable() {
    disable(true)
    warn(
      'Vorschau nicht verfügbar. Bitte WebGL 2 und die Grafikbeschleunigung aktivieren.',
    )
  }
  useEffect(() => {
    try {
      art.current = createArt(kind)
    } catch (e) {
      console.error(e)
      unavailable()
    }
    return () => {
      job.current?.abort()
      art.current?.dispose()
      art.current = null
    }
  }, [kind])
  useEffect(() => {
    if (busy || !art.current) return
    let id = 0,
      last = 0
    function frame(now: number) {
      if (!art.current || job.current) return
      if (!last || now - last >= 40) {
        if (playing && last)
          phase.current =
            (phase.current + Math.min(now - last, 100) / duration) % 1
        last = now
        try {
          art.current.draw(canvas.current!, s, phase.current, 760)
        } catch (e) {
          console.error(e)
          unavailable()
          return
        }
        seek.current!.value = String(phase.current)
      }
      if (playing) id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [playing, s, busy])
  async function commit() {
    if (job.current || !art.current) return
    const controller = new AbortController()
    const { signal } = controller
    job.current = controller
    play(false)
    report(0)
    warn('')
    const effect = { ...s, phase: phase.current }
    try {
      const file = await encode(art.current, effect, report, signal)
      signal.throwIfAborted()
      if (file.size > (live ? 6 : 1) * 1024 * 1024) {
        warn(
          'Das Motiv ist zu groß. Bitte das Bannerformat oder ein Standbild wählen.',
        )
        return
      }
      report(100)
      const url = await storeImage(file, libraryId)
      if (!signal.aborted)
        apply({ kind, url, bytes: file.size, text: s.word, effect })
    } catch {
      if (!signal.aborted)
        warn('Motiv konnte nicht gespeichert werden. Bitte erneut versuchen.')
    } finally {
      if (!signal.aborted) {
        job.current = null
        report(undefined)
      }
    }
  }
  function cancel() {
    job.current?.abort()
    close()
  }
  function slider(
    label: string,
    key: 'weight' | 'size' | 'density' | 'motion' | 'grain' | 'bend' | 'seed',
    min = 0,
    max = 100,
    step = 1,
  ) {
    return (
      <label className="fxRange">
        {label}
        <span>
          {s[key]}
          {key === 'weight' || key === 'seed' ? '' : ' %'}
        </span>
        <input
          aria-label={label}
          type="range"
          min={min}
          max={max}
          step={step}
          value={s[key]}
          onChange={(e) => change({ [key]: Number(e.target.value) })}
        />
      </label>
    )
  }
  return (
    <Dialog
      open
      className="dialog fxStudio"
      maxWidth={false}
      aria-labelledby="fx-name"
      onClose={cancel}
    >
      <WindowClose run={cancel} />
      <div className="fxTitle flex">
        <Glyph />
        <h2 id="fx-name">{blocks[kind]}</h2>
        <span>Mail-Design</span>
      </div>
      <div className="fxMain">
        <div className="fxStage">
          <div className="fxFrame">
            <canvas ref={canvas} aria-label="Motivvorschau" />
          </div>
          <div className="flex fxTimeline">
            <Icon
              label={playing ? 'Pausieren' : 'Abspielen'}
              run={() => {
                if (!busy) play(!playing)
              }}
            >
              {playing ? <Pause /> : <Play />}
            </Icon>
            <input
              ref={seek}
              aria-label="Bildposition"
              type="range"
              min={0}
              max={1}
              step={0.001}
              defaultValue={s.phase}
              disabled={busy}
              onChange={(e) => {
                play(false)
                phase.current = Number(e.target.value)
                change({ phase: phase.current })
              }}
            />
            <span>{s.wide ? '3 : 1' : '16 : 9'}</span>
          </div>
        </div>
        <fieldset disabled={busy} className="fxControls">
          <div className="flex">
            <b className="grow">Schriftzug</b>
            <Icon
              label="Motiv zurücksetzen"
              run={() => {
                const base = preset(kind)
                phase.current = base.phase
                set(base)
              }}
            >
              <RotateCcw />
            </Icon>
          </div>
          <div className="flex fxWord">
            <input
              aria-label="Schriftzug"
              type="text"
              maxLength={70}
              value={s.word}
              placeholder="Ohne Text"
              onChange={(e) => change({ word: e.target.value })}
            />
            <input
              aria-label="Schriftfarbe"
              type="color"
              value={s.tint}
              onChange={(e) => change({ tint: e.target.value })}
            />
          </div>
          {s.word && (
            <>
              {slider('Breite', 'size', 10)}
              {slider('Schriftstärke', 'weight', 100, 900, 100)}
            </>
          )}
          <b>Farbpalette</b>
          <div className="flex fxSwatches">
            {s.palette.map((color, i) => (
              <input
                key={i}
                aria-label={'Farbe ' + (i + 1)}
                title={color}
                type="color"
                value={color}
                onChange={(e) =>
                  change({
                    palette: s.palette.map((c, j) =>
                      i === j ? e.target.value : c,
                    ),
                  })
                }
              />
            ))}
          </div>
          {flux ? slider('Leuchtkraft', 'density') : slider('Körnung', 'grain')}
          {slider('Bewegung', 'motion')}
          {!flux && (
            <>
              {slider('Verformung', 'bend', 0, 120)}
              {slider('Variante', 'seed', 0, 999)}
            </>
          )}
        </fieldset>
      </div>
      <div className="fxFooter">
        <div className="flex">
          <select
            aria-label="Seitenverhältnis"
            disabled={busy}
            value={Number(s.wide)}
            onChange={(e) => change({ wide: e.target.value === '1' })}
          >
            <option value="0">Bild · 16:9</option>
            <option value="1">Banner · 3:1</option>
          </select>
          <select
            aria-label="Bildformat"
            disabled={busy}
            value={Number(s.animated)}
            onChange={(e) => change({ animated: e.target.value === '1' })}
          >
            <option value="0">Standbild · PNG</option>
            <option value="1">Animation · GIF</option>
          </select>
          <div className="grow" />
          <button onClick={cancel}>Abbrechen</button>
          <button
            className="btn primary"
            disabled={busy || unsupported}
            onClick={commit}
          >
            <Check />
            {busy
              ? progress === 100
                ? 'Speichern …'
                : progress + ' %'
              : 'Übernehmen'}
          </button>
        </div>
        <small role="status">
          {error ||
            (s.animated
              ? 'Das GIF läuft in Schleife. Manche Mailprogramme zeigen nur das erste Bild.'
              : 'Der aktuelle Moment wird als Bild eingefügt. Mit Pause kannst du ihn festhalten.')}
        </small>
      </div>
    </Dialog>
  )
}

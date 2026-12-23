import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import { readSettings } from '../flow/looks'
import { createRenderer } from '../flow/renderer'
import { createFlux, drawWord } from './flux'
import { live } from '../mode'

export type EffectKind = 'flux' | 'grain'
export function preset(kind: EffectKind) {
  const flux = kind === 'flux'
  return {
    word: flux ? 'WIZM' : '',
    tint: '#fff4fb',
    size: 94,
    weight: 900,
    wide: false,
    palette: flux
      ? ['#853ef6', '#0f81f0', '#08c3e1']
      : ['#090426', '#2c1981', '#7f3ab9', '#d968ce', '#ffd4e9'],
    motion: flux ? 89 : 71,
    density: 62,
    grain: 18,
    bend: 88,
    seed: 684,
    animated: false,
    phase: flux ? 0 : 7.1 / 16,
  }
}
export type Effect = ReturnType<typeof preset>
export const duration = 5600

export function createArt(kind: EffectKind) {
  const surface = document.createElement('canvas')
  const flux = kind === 'flux' ? createFlux(surface) : null
  const grain = kind === 'grain' ? createRenderer(surface) : null
  const gl = surface.getContext('webgl2')!
  function draw(
    canvas: HTMLCanvasElement,
    s: Effect,
    phase: number,
    width: number,
  ) {
    const height = Math.round(width / (s.wide ? 3 : 16 / 9))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    if (gl.isContextLost()) throw Error('Grafikbeschleunigung nicht verfügbar.')
    if (flux) flux.draw(width, height, s, phase)
    if (grain) {
      const settings = readSettings({
        'flow.look': 'iris',
        'flow.motion': s.motion,
        'flow.seed': s.seed,
        'flow.scale': 109,
        'flow.angle': -178,
        'flow.x': -20,
        'flow.y': -2,
        'flow.bend': s.bend,
        'flow.grain': s.grain,
        'flow.size': 0.7,
        'flow.blur': 49,
        'flow.flecks': 29,
        'flow.blend': 'additive',
        ...Object.fromEntries(
          s.palette.map((color, i) => ['iris.color' + i, color]),
        ),
      })
      grain.draw({ width, height, aspect: width / height, phase, settings })
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: s.animated })!
    ctx.fillStyle = '#07051b'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(surface, 0, 0)
    if (grain) drawWord(ctx, width, height, s)
    return ctx
  }
  function dispose() {
    grain?.dispose()
    flux?.dispose()
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return { draw, dispose }
}

export async function encode(
  art: ReturnType<typeof createArt>,
  s: Effect,
  progress: (value: number) => void,
  signal: AbortSignal,
) {
  const canvas = document.createElement('canvas')
  if (!s.animated) {
    art.draw(canvas, s, s.phase, live ? 1080 : 760)
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error('PNG'))),
        'image/png',
      ),
    )
    return new File([png], 'Motiv.png', { type: 'image/png' })
  }
  const gif = GIFEncoder()
  const frames = live ? 40 : 28
  const width = live ? 480 : 268
  // One palette for the entire loop keeps smooth gradients from flickering.
  let palette: ReturnType<typeof quantize> | undefined
  for (let i = 0; i < frames; i++) {
    signal.throwIfAborted()
    const ctx = art.draw(canvas, s, (s.phase + i / frames) % 1, width)
    const pixels = ctx.getImageData(0, 0, width, canvas.height).data
    palette ??= quantize(pixels, 192)
    gif.writeFrame(applyPalette(pixels, palette), width, canvas.height, {
      palette: i === 0 ? palette : undefined,
      delay: duration / frames,
      repeat: 0,
    })
    progress(Math.round((100 * (i + 1)) / frames))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  gif.finish()
  return new File([new Uint8Array(gif.bytes())], 'Motiv.gif', {
    type: 'image/gif',
  })
}

import { useEffect, useRef } from 'react'
import { createRenderer } from './flow/renderer'
import { readSettings } from './flow/looks'
export type Palette = 'iris' | 'sun'
export const tones = {
  iris: ['#1b1044', '#452fbb', '#946cf1', '#e96ad7', '#ffcfba'],
  sun: ['#ec915f', '#ffca94', '#f8c5c6', '#c8dfcc', '#f6d638'],
}

function grain() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 146
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(146, 146)
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = Math.random() > 0.5 ? 255 : 0
    pixels.data.set([n, n, n, Math.floor(Math.random() * 34)], i)
  }
  ctx.putImageData(pixels, 0, 0)
  return 'url(' + canvas.toDataURL() + ')'
}
export function GrainFlow({ palette }: { palette: Palette }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    document.documentElement.style.setProperty('--grain', grain())
  }, [])
  useEffect(() => {
    document.documentElement.dataset.palette = palette
    const canvas = ref.current!
    let renderer: ReturnType<typeof createRenderer>
    try {
      renderer = createRenderer(canvas)
    } catch {
      return
    }
    const look = palette === 'iris' ? 'iris' : 'opal'
    const settings = readSettings({
      'flow.look': look,
      'flow.angle': -178,
      'flow.bend': 88,
      'flow.scale': 109,
      'flow.blur': 49,
      'flow.grain': 32,
      'flow.blend': 'additive',
      'flow.size': 0.9,
      'flow.motion': 71,
      'flow.flecks': 29,
      ...Object.fromEntries(
        tones[palette].map((c, i) => [look + '.color' + i, c]),
      ),
    })
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    let timer = 0
    function draw() {
      clearTimeout(timer)
      if (document.hidden) return
      const width = Math.min(980, window.innerWidth),
        height = 320
      renderer.draw({
        width,
        height,
        aspect: 1.9,
        settings,
        phase: media.matches ? 0.45 : performance.now() / 43000,
      })
      if (!media.matches) timer = window.setTimeout(draw, 90)
    }
    draw()
    media.addEventListener('change', draw)
    document.addEventListener('visibilitychange', draw)
    window.addEventListener('resize', draw)
    return () => {
      clearTimeout(timer)
      renderer.dispose()
      media.removeEventListener('change', draw)
      document.removeEventListener('visibilitychange', draw)
      window.removeEventListener('resize', draw)
    }
  }, [palette])
  return (
    <div className="grainFlow" aria-hidden>
      <canvas ref={ref} />
    </div>
  )
}

export function Logowave() {
  return <span aria-hidden className="logowave" />
}

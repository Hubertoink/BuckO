// Toolcraft Studio Flux, reduced to the loopable passes for email artwork.
import { gpu } from './gpu'
import pigmentShader from './pigment.frag?raw'
import sourceShader from './source.frag?raw'
import type { Effect } from './render'

function rgb(hex: unknown) {
  const n = parseInt(String(hex).slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export function drawWord(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  { word, size, weight, tint }: Effect,
) {
  if (word) {
    ctx.font = weight + ' 180px "Inter", sans-serif'
    ctx.fillStyle = tint
    const m = ctx.measureText(word)
    const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
    const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
    const scale = Math.min(
      (width * size) / 100 / Math.max(w, 1),
      (height * 0.77) / Math.max(h, 1),
    )
    ctx.save()
    ctx.translate(width / 2, height / 2)
    ctx.scale(scale, scale)
    ctx.fillText(
      word,
      (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
      (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
    )
    ctx.restore()
  }
}
export function createFlux(canvas: HTMLCanvasElement) {
  const { gl, pass, run, surface, resize, dispose } = gpu(canvas)
  const pigment = surface(),
    lettering = surface()
  const generate = pass(pigmentShader),
    source = pass(sourceShader)
  const glyphs = document.createElement('canvas')
  const ctx = glyphs.getContext('2d')!
  let last = ''
  function draw(
    width: number,
    height: number,
    settings: Effect,
    phase: number,
  ) {
    const metric = [width / height, 1]
    if (resize(pigment, width, height)) {
      canvas.width = width
      canvas.height = height
      run(generate, pigment, {}, { metric })
    }
    const { word, weight, size, tint, palette, motion, density } = settings
    const key = JSON.stringify([word, weight, size, width, height])
    if (last !== key) {
      glyphs.width = width
      glyphs.height = height
      drawWord(ctx, width, height, settings)
      gl.bindTexture(gl.TEXTURE_2D, lettering.texture)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        glyphs,
      )
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      last = key
    }
    run(
      source,
      null,
      { pigment, lettering },
      {
        metric,
        phase: phase * Math.PI * 2,
        drift: motion / 100,
        cold: rgb(palette[0]),
        middle: rgb(palette[1]),
        hot: rgb(palette[2]),
        brightness: density / 100,
        paper: rgb(tint),
      },
    )
  }
  return { draw, dispose }
}

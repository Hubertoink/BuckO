import { common, vertex } from './flow'

export type Surface = {
  texture: WebGLTexture
  buffer: WebGLFramebuffer
  width: number
  height: number
}

type Pass = {
  program: WebGLProgram
  uniforms: Record<string, WebGLUniformLocation>
}

export function gpu(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    preserveDrawingBuffer: true,
    premultipliedAlpha: true,
  })
  if (!context) {
    throw new Error('Flux benötigt WebGL 2.')
  }
  const gl = context
  const surfaces: Surface[] = []
  const programs: Pass[] = []
  function compile(type: number, source: string) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    return shader
  }
  const vs = compile(gl.VERTEX_SHADER, vertex)
  function pass(code: string): Pass {
    const fs = compile(gl.FRAGMENT_SHADER, common + code)
    const program = gl.createProgram()!
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(
        [
          gl.getShaderInfoLog(vs),
          gl.getShaderInfoLog(fs),
          gl.getProgramInfoLog(program),
        ].join(' '),
      )
    }
    gl.deleteShader(fs)
    const uniforms: Pass['uniforms'] = {}
    for (
      let i = 0;
      i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      i++
    ) {
      const { name } = gl.getActiveUniform(program, i)!
      uniforms[name] = gl.getUniformLocation(program, name)!
    }
    const result = { program, uniforms }
    programs.push(result)
    return result
  }

  function surface(): Surface {
    const texture = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const buffer = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      texture,
      0,
    )
    const output = { buffer, texture, width: 0, height: 0 }
    surfaces.push(output)
    return output
  }

  function resize(s: Surface, width: number, height: number) {
    if (s.width === width && s.height === height) return false
    s.width = width
    s.height = height
    gl.bindTexture(gl.TEXTURE_2D, s.texture)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    )
    return true
  }

  function run(
    pass: Pass,
    output: Surface | null,
    inputs: Record<string, Surface> = {},
    values: Record<string, number | boolean | number[]> = {},
  ) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, output?.buffer ?? null)
    if (output) gl.viewport(0, 0, output.width, output.height)
    else gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    gl.useProgram(pass.program)
    let slot = 0
    for (const key in inputs) {
      gl.activeTexture(gl.TEXTURE0 + slot)
      gl.bindTexture(gl.TEXTURE_2D, inputs[key].texture)
      gl.uniform1i(pass.uniforms[key], slot++)
    }
    for (const key in values) {
      const value = values[key],
        loc = pass.uniforms[key]
      if (!loc) continue
      if (typeof value === 'boolean') gl.uniform1i(loc, +value)
      else if (typeof value === 'number') gl.uniform1f(loc, value)
      else if (value.length === 2) gl.uniform2fv(loc, value)
      else gl.uniform3fv(loc, value)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  function dispose() {
    for (const { texture, buffer } of surfaces) {
      gl.deleteTexture(texture)
      gl.deleteFramebuffer(buffer)
    }
    programs.forEach(({ program }) => gl.deleteProgram(program))
    gl.deleteShader(vs)
  }
  return { gl, pass, surface, resize, run, dispose }
}

import field from "./field.glsl?raw";
import blur from "./blur.glsl?raw";
import finish from "./finish.glsl?raw";
import type { Settings } from "./looks";

const vertex = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2(gl_VertexID==1 ? 2. : 0.,gl_VertexID==2 ? 2. : 0.);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;

function compile(gl: WebGL2RenderingContext, fragment: string) {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    const shaders = gl.getAttachedShaders(program) ?? [];
    throw new Error(shaders.map(s => gl.getShaderInfoLog(s)).join(" ") + gl.getProgramInfoLog(program));
  }
  const locations: Record<string, WebGLUniformLocation> = {};
  for (let i=0; i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS); i++) {
    const name=gl.getActiveUniform(program,i)!.name;
    locations[name.split("[")[0]]=gl.getUniformLocation(program,name)!;
  }
  return { program, locations };
}

export interface Frame {
  width: number;
  height: number;
  aspect: number;
  phase: number;
  settings: Settings;
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const context=canvas.getContext("webgl2",{alpha:true,antialias:false,depth:false,preserveDrawingBuffer:true});
  if (!context) throw new Error("Grain Flow benötigt WebGL 2. Bitte Grafikbeschleunigung aktivieren.");
  const gl=context;
  const source=compile(gl,field), gaussian=compile(gl,blur), grain=compile(gl,finish);
  const buffer=gl.createFramebuffer();
  const half=!!gl.getExtension("EXT_color_buffer_float");
  const textures=[gl.createTexture(),gl.createTexture()];
  for (const texture of textures) {
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  }
  gl.disable(gl.DITHER);
  const max=Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE));
  let tw=0, th=0;
  function target(index:number) {
    gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,textures[index],0);
    gl.viewport(0,0,tw,th);
  }
  function prepare({width,height,aspect,phase,settings:s}:Frame) {
    // At 6 samples per Gaussian sigma the field can be filtered at a lower
    // resolution. The final pass always generates grain at native output size.
    const sigma=.16*Math.pow(s.blur/100,2);
    const scale=Math.min(1,max/Math.max(width,height),6/(Math.max(sigma,.00001)*Math.min(width,height)));
    const w=Math.min(max,Math.max(1,Math.round(width*scale)));
    const h=Math.min(max,Math.max(1,Math.round(height*scale)));
    if (tw!==w || th!==h) {
      tw=w; th=h;
      for(const texture of textures) {
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texImage2D(gl.TEXTURE_2D,0,half?gl.RGBA16F:gl.RGBA,w,h,0,gl.RGBA,half?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
      }
    }
    target(0);
    gl.useProgram(source.program);
    const u=source.locations;
    gl.uniform3fv(u.c,s.palette);
    gl.uniform1i(u.motif,s.index);
    gl.uniform1f(u.aspect,aspect);
    gl.uniform1f(u.zoom,s.scale/100);
    gl.uniform1f(u.turn,s.angle*Math.PI/180);
    gl.uniform1f(u.bend,s.bend/44);
    gl.uniform1f(u.motion,s.motion/100);
    gl.uniform2f(u.shift,s.x/125,s.y/125);
    const t=(phase%1)*Math.PI*2;
    gl.uniform2f(u.orbit,Math.sin(t),Math.cos(t));
    gl.uniform2f(u.variation,14*Math.sin(s.seed*42.7),15*Math.sin(s.seed*83.1));
    gl.uniform4f(u.region,0,0,1,1);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if (sigma>0) {
      gl.useProgram(gaussian.program);
      const radius=sigma*Math.min(width,height);
      for (let i=0;i<2;i++) {
        target(1-i);
        gl.bindTexture(gl.TEXTURE_2D,textures[i]);
        gl.uniform2f(gaussian.locations.axis,i===0?radius/width:0,i===1?radius/height:0);
        gl.drawArrays(gl.TRIANGLES,0,3);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,textures[0]);
    gl.useProgram(grain.program);
    const f=grain.locations;
    gl.uniform1f(f.size,s.size);
    gl.uniform1i(f.blendMode,s.blend);
    for(const key of ["grain","flecks","response","contrast","saturation","opacity"] as const) {
      gl.uniform1f(f[key],s[key]/100);
    }
  }
  function tile(frame:Frame,x:number,y:number,w:number,h:number) {
    if (canvas.width!==w) canvas.width=w;
    if (canvas.height!==h) canvas.height=h;
    if(gl.drawingBufferWidth!==w || gl.drawingBufferHeight!==h) throw new Error("Zu wenig Grafikspeicher.");
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    const f=grain.locations;
    gl.uniform4f(f.region,x/frame.width,1-(y+h)/frame.height,w/frame.width,h/frame.height);
    gl.uniform2f(f.origin,x,y);
    gl.uniform2f(f.extent,w,h);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  let preview: Frame | undefined;
  function draw(frame:Frame) {
    preview=frame;
    prepare(frame);
    tile(frame,0,0,frame.width,frame.height);
  }
  function exportTiles(frame:Frame, signal:AbortSignal, paint:(x:number,y:number,w:number,h:number)=>void) {
    if(gl.isContextLost()) throw new Error("Die GPU wird neu gestartet.");
    try {
      prepare(frame);
      // A fixed stride keeps grain continuous through partial edge tiles.
      const stride=Math.min(2048,max);
      for(let y=0;y<frame.height;y+=stride) for(let x=0;x<frame.width;x+=stride) {
        signal.throwIfAborted();
        const w=Math.min(stride,frame.width-x), h=Math.min(stride,frame.height-y);
        tile(frame,x,y,w,h);
        paint(x,y,w,h);
      }
    } finally {
      if(preview) draw(preview);
    }
  }
  function dispose() {
    for(const texture of textures) gl.deleteTexture(texture);
    gl.deleteFramebuffer(buffer);
    for(const pass of [source,gaussian,grain]) gl.deleteProgram(pass.program);
  }
  return {canvas,draw,exportTiles,dispose};
}

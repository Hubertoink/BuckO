export const vertex = `#version 300 es
out vec2 uv;
void main(){
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv*2.-1.,0.,1.);
}`

export const common = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 frag;
uniform vec2 metric;
vec2 pigmentCoords(vec2 q,float phase,float drift,out vec2 motion){
  motion = vec2(sin(q.y*7.+phase+sin(q.x*6.-phase)),
                cos(q.x*8.-phase+sin(q.y*8.+phase)));
  // Taper displacement at the edge instead of stretching the border texels.
  return uv + motion*(drift*.026)/metric * smoothstep(vec2(0.),vec2(.052),min(uv,1.-uv));
}
`

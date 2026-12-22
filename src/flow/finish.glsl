#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
out vec4 result;
uniform sampler2D field;
uniform vec4 region;
uniform vec2 origin, extent;
uniform float size, grain, flecks, contrast, saturation, opacity;
uniform int blendMode;
uniform float response;

float randomAt(vec2 xy, uint stream) {
  uvec2 p=uvec2(floor(xy));
  uint h=p.x*1597334677u+p.y*3812015801u+stream;
  h=(h^(h>>16u))*2246822519u;
  h=(h^(h>>13u))*3266489917u;
  return float(h^(h>>16u))*(1./4294967296.);
}
// Signed grain is centered at neutral gray for soft light. Each channel
// follows its own response while sharing the same stationary grain pattern.
vec3 blendGrain(vec3 base, float n) {
  if (blendMode == 1) {
    vec3 curve = mix(((16.*base-12.)*base+4.)*base, sqrt(base), step(vec3(.25),base));
    float k = clamp(4.4*n,-1.,1.);
    return base+k*(k<0. ? base*(1.-base) : curve-base);
  }
  if (blendMode == 2) {
    return base*clamp(1.+2.*min(n,0.),0.,1.);
  }
  return base+4.*n*base*(1.-base);
}
void main() {
  vec2 px=origin+vec2(gl_FragCoord.x,extent.y-gl_FragCoord.y);
  vec3 col=texture(field,region.xy+uv*region.zw).rgb;
  float luma=dot(col,vec3(.2126,.7152,.0722));
  col=mix(vec3(luma),col,saturation);
  col=(col-.45)*contrast+.45;
  vec2 cell=px/max(size,1.);
  float a=randomAt(cell,345u);
  float b=randomAt(cell,65879u);
  float d=randomAt(px,14357u);
  float grit=(a+b-1.)*min(size,1.);
  float spots=smoothstep(.925,.999,randomAt(px/(1.36*max(1.,size)),99u));
  float speck=(.036-spots)*flecks;
  float weight=.43+.57*smoothstep(0.,.35,luma);
  float textureNoise=grain*.206*grit + speck*.46*min(size,1.);
  vec3 original=col+(weight*textureNoise+(d-.5)*(.00392+.044*grain));
  if(blendMode==0 || response==0. || (grain==0. && flecks==0.)) {
    col=original;
  } else {
    float n=textureNoise+(d-.5)*.044*grain;
    vec3 blended=blendGrain(clamp(col,0.,1.),n)+(d-.5)*.00392;
    col=mix(clamp(original,0.,1.),clamp(blended,0.,1.),response);
  }
  result=vec4(clamp(col,0.,1.)*opacity,opacity);
}

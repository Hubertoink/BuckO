uniform sampler2D pigment, lettering;
uniform vec3 cold, middle, hot, paper;
uniform float phase, drift, brightness;

vec4 marble(vec2 st) {
  vec4 c = texture(pigment, st);
  vec3 rgb = cold*c.r + middle*c.g + hot*c.b;
  float value = max(c.r,max(c.g,c.b));
  rgb += vec3(.52,.46,.54)*c.a*value;
  return clamp(vec4(rgb, value*1.6)*brightness,0.,1.);
}

void main() {
  vec2 motion;
  vec2 st = pigmentCoords((uv-.5)*metric,phase,drift,motion);
  vec4 source = marble(st);
  float mask = texture(lettering, uv).a;
  vec3 sheen = mix(cold,hot,.5+.48*sin(6.*uv.x+2.1*uv.y+phase));
  vec3 ink = paper * (.92 + .08*sheen) + .08*source.rgb;
  source = mix(source,vec4(min(ink,vec3(1)),1.),mask);
  frag = source;
}

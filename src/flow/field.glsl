#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform vec3 c[5];
uniform int motif;
uniform float aspect, zoom, turn, bend, motion;
uniform vec2 shift, orbit, variation;
uniform vec4 region;

float hash(vec2 p) {
  vec3 v = fract(p.xyx * vec3(0.1031,0.1030,0.0973));
  v += dot(v,v.yzx + 33.33);
  return fract((v.x+v.y)*v.z);
}
float noise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y)*2.-1.;
}
float hill(float x,float w) { return exp(-x*x/(w*w)); }
float spot(vec2 p,vec2 origin,vec2 radius) {
  vec2 d=(p-origin)/radius;
  return exp(-dot(d,d));
}
vec3 ramp(float x) {
  return mix(mix(mix(mix(c[0],c[1],smoothstep(.0,.28,x)),c[2],smoothstep(.26,.55,x)),
             c[3],smoothstep(.54,.77,x)),c[4],smoothstep(.76,1.,x));
}

vec3 silver(vec2 p, float n) {
  float x=p.x,y=p.y;
  vec3 col=mix(c[2],c[3],.09+.62*hill(x-.05,.19)+.13*n);
  col=mix(col,c[4],.62*spot(p,vec2(-.02,.37),vec2(.17,.117)));
  // A cool folded edge cuts across the highlights.
  float seam=y+.565*x-.42-.04*sin(4.*x);
  col=mix(col,c[1],.67*hill(seam,.107));
  col=mix(col,c[0],.42*hill(seam,.033));
  col=mix(col,c[1],.32*hill(seam-.22,.085)*smoothstep(.18,.88,x));
  float rim=y-.85+.82*(x-.51)*(x-.51);
  col=mix(col,c[3],.85*hill(rim+.03,.115));
  col=mix(col,c[4],.88*hill(rim,.055)*hill(x-.32,.145));
  col=mix(col,c[1],.48*hill(rim-.12,.078));
  col=mix(col,c[0],.93*hill(rim-.143,.069));
  col=mix(col,c[4],smoothstep(.18,.31,rim)*(1.-smoothstep(.15,.83,x)));
  float fold=length((p-vec2(1.065,.66))*vec2(1.18,.87));
  col=mix(col,c[1],.56*hill(fold-.33,.105));
  col=mix(col,c[0],.94*(1.-smoothstep(.274,.374,fold)));
  col=mix(col,c[1],.34*hill(fold-.179,.053));
  return col;
}
vec3 tidal(vec2 p,float n) {
  float x=p.x, y=p.y;
  float t=y+1.12*x+.09*sin(5.*x-1.6*y);
  vec3 col=mix(c[3],c[2],smoothstep(-.23,.86,x+.16*n));
  col=mix(col,c[1],.53*smoothstep(.35,1.1,x+y*.31));
  col=mix(col,c[4],.53*hill(y+.79*x-.37,.128)*hill(x-.32,.37));
  col=mix(col,c[1],.62*hill(y+.78*x-.25,.083));
  col=mix(col,c[0],.36*hill(t-.54,.063)+.36*hill(t-1.,.112));
  col=mix(col,c[2],.54*hill(t-.78,.108));
  col=mix(col,c[0],.51*hill(t-1.33,.092)+.43*hill(t-1.8,.11));
  col=mix(col,c[2],.56*hill(t-1.58,.13));
  return col;
}
vec3 rouge(vec2 p,float n) {
  float x=p.x, y=p.y;
  vec3 col=mix(c[3],c[2],.18+.32*n+.21*sin(y*13.));
  float cut=x+.037*sin(y*11.)+.167*y+.11*n;
  col=mix(col,c[2],smoothstep(.34,.55,cut)*.83);
  col=mix(col,c[1],smoothstep(.48,.62,cut));
  col=mix(col,c[4],.58*spot(p,vec2(.89,.22),vec2(.19,.29)));
  col=mix(col,c[3],.42*spot(p,vec2(.78,.28),vec2(.21,.17)));
  col=mix(col,c[3],.48*spot(p,vec2(.59,.48),vec2(.055,.078)));
  col=mix(col,c[0],.89*spot(p,vec2(.61,.07),vec2(.092,.055)));
  col=mix(col,c[2],.63*spot(p,vec2(.05,.94),vec2(.18,.09)));
  float pool=length((p-vec2(.484,.815))*vec2(.86,1.16));
  col=mix(col,c[0],1.-smoothstep(.083,.24,pool+.093*n));
  col=mix(col,c[0],.97*hill(x-.24-.84*(1.-y),.044)*smoothstep(.69,.94,y));
  col=mix(col,c[0],.76*hill(y-.9-(x-.72)*.67,.065)*smoothstep(.41,.78,x));
  col=mix(col,c[4],smoothstep(.85,1.03,x+.035*n)*hill(y-.76,.22));
  return col;
}
vec3 opal(vec2 p,float n) {
  float d=p.y+.17*sin(p.x*4.+.9)+.09*n;
  float s=length((p-vec2(.28,.92))*vec2(.7,1.));
  return ramp(.48+.19*sin(6.6*d)+.38*hill(d-.47,.086)-.45*hill(s-.29,.13)
              +.28*hill(s-.51,.066)+.09*n);
}
vec3 flare(vec2 p,float n) {
  float d=length((p-vec2(.33,.86))*vec2(.73,1.18))+.04*n;
  return ramp(.12+.44*p.x+.27*cos(6.*d)+.55*hill(d-.59,.115)
              +.44*hill(d-.31,.036)-.27*hill(d-.41,.06)+.09*n);
}
vec3 iris(vec2 p,float n) {
  p-=vec2(.58,.46);
  vec2 q=mat2(.8,.6,-.6,.8)*p;
  float a=length(q*vec2(.79,1.23))+.04*n;
  float b=length((q-vec2(.14,.08))*vec2(1.,.8));
  return ramp(.18+.21*n+.62*hill(a-.33,.11)+.34*hill(b-.27,.036)
             +.28*hill(q.x+.34,.23)-.19*q.y);
}

void main() {
  vec2 p=region.xy+vec2(uv.x,1.-uv.y)*region.zw-.5;
  float ratio=aspect/(motif==0 ? 1.15 : 1.5);
  p*=vec2(pow(ratio,.52),pow(ratio,-.48));
  p=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*(p-shift)/zoom+.5;
  p+=variation*.011;
  vec2 m=motion*orbit;
  vec2 k=p+variation+m*.42;
  vec2 f=vec2(noise(k*2.+7.12),noise(k*2.-3.78));
  vec2 g=vec2(noise(k*5.2+f*.42),noise(k*4.3-7.3));
  float style=motif==0 ? .58 : motif==1 ? .75 : 1.32;
  p+=bend*style*(.119*f+.045*g)+.083*m;
  p+=.086*motion*vec2(sin(5.*p.y)*orbit.y,cos(4.*p.x)*orbit.x);
  float n=.66*noise(p*4.1+k*.39)+.32*noise(p*9.+k)+.16*noise(p*18.);
  vec3 col;
  if(motif==0) col=silver(p,n);
  else if(motif==1) col=tidal(p,n);
  else if(motif==2) col=rouge(p,n);
  else if(motif==3) col=opal(p,n);
  else if(motif==4) col=flare(p,n);
  else col=iris(p,n);
  result=vec4(col+.033*n,1.);
}

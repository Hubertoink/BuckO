#version 300 es
precision highp float;
in vec2 uv;
out vec4 result;
uniform sampler2D field;
uniform vec2 axis;
void main(){
  vec3 sum=texture(field,uv).rgb;
  float norm=1.;
  for(int i=1;i<=12;i++){
    float s=float(i)*.25;
    float w=exp(-.5*s*s);
    sum+=w*(texture(field,uv+axis*s).rgb+texture(field,uv-axis*s).rgb);
    norm+=2.*w;
  }
  result=vec4(sum/norm,1.);
}

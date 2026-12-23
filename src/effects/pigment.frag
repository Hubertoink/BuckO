// Cache a height map and three dye concentrations. The palette stays editable.
const mat2 spin = mat2(.8, .6, -.6, .8);
vec2 fold(vec2 q, float scale, float strength) {
  vec2 p = q * scale;
  p.x += strength * (sin(p.y + 1.7) + .43 * cos(1.63*p.y));
  p.y += strength * sin(p.x - 1.1);
  p.x -= strength * sin(p.y - .85);
  return p/scale;
}
void main() {
  vec2 q = (uv - .5) * metric;
  vec2 p = q;
  float k = 11.;
  float marble = 0.;
  float weight = .55;
  for (int i = 0; i < 9; i++) {
    p = spin * fold(p, k, i == 0 ? .51 : .77);
    marble += weight * sin(k*p.y + .68*cos(p.x*k));
    weight *= .76;
    k *= 1.86;
  }
  // Bring the large-scale folds back into the original coordinate system.
  for (int i = 0; i < 9; i++) p = p * spin;
  vec2 st = p / metric + .5;
  float x = st.x, y = st.y - .5;
  float l = x - .118 - .56*y*y - .09*y;
  float r = x - .682 - .48*y + .38*y*y;
  float b = x - .817 - .52*y + .34*y*y;
  float cyan = max(exp(-53.*l*l), .81 * smoothstep(.3,.56,x-y-.79));
  float pink = exp(-53.*r*r);
  float purple = max(exp(-115.*b*b), exp(-55.*(l-.105)*(l-.105))*.55);
  vec3 zones = vec3(cyan, purple, pink);
  float height = .51 + .49*marble + .065*sin(117.*p.y+marble*3.)
                    + .08*cos(53.*p.x - 18.*p.y);
  float vein = pow(max(.0, 1.-abs(marble-.13)*5.), 3.);
  float light = clamp(.06 + .91*height + .34*vein, .06, 1.18);
  float glint = smoothstep(.7,1.08,height + .18*vein);
  frag = vec4(zones * light, glint);
}

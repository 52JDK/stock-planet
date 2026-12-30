varying vec3 vColor;
varying float vAlpha;
varying float vDefocus;
varying float vGlow;
uniform float uOverview;
void main() {
  float radius = length(gl_PointCoord-vec2(.5));
  float d = radius * (1. + 1.5*vGlow);
  float core = 1.-smoothstep(.02,.24,d);
  float halo = pow(max(0.,1.-2.*d),2.2);
  float diffuse = .40 * pow(max(0.,1.-2.*d),1.65);
  vec3 color = mix(vColor,vec3(1.),core*mix(.37,.12,uOverview)*(1.-vDefocus));
  float alpha = mix(halo*.82+core*.95, diffuse, vDefocus);
  float glow = .53*vGlow*exp(-19.*radius*radius);
  gl_FragColor = vec4(color,clamp((alpha+glow)*vAlpha,0.,1.));
}

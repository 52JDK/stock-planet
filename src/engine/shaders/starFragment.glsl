varying vec3 vColor;
varying float vBrightness;
varying float vSize;
uniform float uFade;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;
  float core = 1.0 - smoothstep(0.0, mix(.66, .36, vSize), d);
  float halo = pow(max(0.0, 1.0 - d), 2.2) * mix(.18, .85, vSize);
  float intensity = (core * .88 + halo) * vBrightness * uFade;
  vec3 color = mix(vColor, vec3(.98, .97, .94), core * .5);
  gl_FragColor = vec4(color, clamp(intensity, 0.0, 1.0));
}

varying vec3 vColor;
varying float vAlpha;
varying float vDistant;

void main() {
  float r = length(gl_PointCoord - vec2(.5));
  // A fine dark rim separates adjacent stocks. Standard alpha compositing
  // keeps many overlapping red/green samples from clipping to white.
  float aa = min(.18, .52 * fwidth(r));
  float disk = 1. - smoothstep(.31 - aa, .31 + aa, r);
  float rim = 1. - smoothstep(.44 - aa, .44 + aa, r);
  float pin = 1. - smoothstep(.04, .47, r);
  vec3 color = mix(vec3(.01, .035, .065), linearToOutputTexel(vec4(vColor,1.)).rgb, mix(disk, 1., vDistant));
  gl_FragColor = vec4(color, vAlpha * mix(rim, pin, vDistant));
}

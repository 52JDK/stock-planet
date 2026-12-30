varying vec3 vColor;
varying float vCoverage;
varying float vDistant;

void main() {
  float r = length(gl_PointCoord - vec2(.5));
  // A flat, opaque interior: only the edge is antialiased. No size-dependent dark border.
  float aa = min(.18, .5 * fwidth(r));
  float disk = 1. - smoothstep(.31 - aa, .31 + aa, r);
  float core = exp(-r * r * 35.);
  float halo = exp(-r * r * 14.) * (1. - smoothstep(.34, .50, r));
  float coverage = mix(disk, core * .84 + halo * .16, vDistant);
  gl_FragColor = vec4(linearToOutputTexel(vec4(vColor, 1.)).rgb, vCoverage * coverage);
}
